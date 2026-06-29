FROM node:18-alpine

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm install

# Copy frontend files
COPY . .

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host"]
