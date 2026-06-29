import { prisma } from "../db";
import { encryptToken, decryptToken } from "../crypto";

export class GoogleAuthService {
  private clientId = process.env.GOOGLE_CLIENT_ID || "";
  private clientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
  private redirectUri = process.env.GOOGLE_REDIRECT_URI || "";

  getAuthUrl(): string {
    const scopes = [
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/gmail.modify",
      "https://www.googleapis.com/auth/calendar",
      "openid",
      "email",
      "profile"
    ];
    
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: "code",
      scope: scopes.join(" "),
      access_type: "offline",
      prompt: "consent"
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async exchangeCode(code: string, userId = "default") {
    console.log("[Google Auth Service] Exchanging authorization code for tokens...");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        redirect_uri: this.redirectUri,
        code,
        grant_type: "authorization_code",
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Google token exchange failed: ${errText}`);
    }

    const data = await res.json();
    const { access_token, refresh_token, expires_in } = data;
    const tokenExpiry = new Date(Date.now() + expires_in * 1000);

    // Fetch user profile info to get the email address
    const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${access_token}` },
    });

    if (!profileRes.ok) {
      throw new Error("Failed to fetch Google user profile info");
    }

    const profile = await profileRes.json();
    const googleEmail = profile.email;

    const encryptedAccess = encryptToken(access_token);
    const encryptedRefresh = encryptToken(refresh_token || "");

    // Upsert GoogleAccount
    await prisma.googleAccount.upsert({
      where: { userId },
      update: {
        googleEmail,
        accessToken: encryptedAccess,
        ...(refresh_token ? { refreshToken: encryptedRefresh } : {}),
        tokenExpiry,
      },
      create: {
        userId,
        googleEmail,
        accessToken: encryptedAccess,
        refreshToken: encryptedRefresh,
        tokenExpiry,
      },
    });

    // Also update general EmailSettings so frontend shows connection status
    await prisma.emailSettings.upsert({
      where: { id: userId },
      update: {
        gmailConnected: true,
        gmailEmail: googleEmail,
        gmailMethod: "OAuth",
        gmailAccessToken: encryptedAccess,
        ...(refresh_token ? { gmailRefreshToken: encryptedRefresh } : {}),
      },
      create: {
        id: userId,
        gmailConnected: true,
        gmailEmail: googleEmail,
        gmailMethod: "OAuth",
        gmailAccessToken: encryptedAccess,
        gmailRefreshToken: encryptedRefresh,
      },
    });

    return { googleEmail, accessToken: access_token };
  }

  async getAccessToken(userId = "default"): Promise<string> {
    const account = await prisma.googleAccount.findUnique({
      where: { userId },
    });

    if (!account) {
      throw new Error("No connected Google account found");
    }

    const now = new Date();
    // If token is expired or expires in next 60 seconds, refresh it
    if (account.tokenExpiry.getTime() - now.getTime() < 60000) {
      console.log("[Google Auth Service] Access token expired or expiring soon. Refreshing...");
      return this.refreshAccessToken(userId);
    }

    return decryptToken(account.accessToken);
  }

  async refreshAccessToken(userId = "default"): Promise<string> {
    const account = await prisma.googleAccount.findUnique({
      where: { userId },
    });

    if (!account || !account.refreshToken) {
      throw new Error("No refresh token available for Google account");
    }

    const refreshToken = decryptToken(account.refreshToken);
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Google token refresh failed: ${errText}`);
    }

    const data = await res.json();
    const { access_token, expires_in } = data;
    const tokenExpiry = new Date(Date.now() + expires_in * 1000);
    const encryptedAccess = encryptToken(access_token);

    await prisma.googleAccount.update({
      where: { userId },
      data: {
        accessToken: encryptedAccess,
        tokenExpiry,
      },
    });

    // Sync with EmailSettings
    await prisma.emailSettings.update({
      where: { id: userId },
      data: {
        gmailAccessToken: encryptedAccess,
      },
    });

    return access_token;
  }
}

export const googleAuthService = new GoogleAuthService();
