/**
 * Returns the Prisma query condition to restrict Case visibility.
 * Axiom A: Cases created by Admin are hidden from Associates by default.
 * Axiom B: A case becomes visible to an Associate only when explicitly assigned (revokedAt is null).
 * Axiom D: Associates never see each other's data.
 */
export function casesScope(user: { id: string; role: string }) {
  if (user.role === "ADMIN") {
    return {};
  }
  return {
    teamAssignments: {
      some: {
        associateId: user.id,
        revokedAt: null
      }
    }
  };
}

/**
 * Returns the Prisma query condition to restrict Calendar Event visibility.
 * Axiom A: Events created by Admin are hidden from Associates by default.
 * Axiom B: Events become visible to an Associate only when explicitly allocated.
 * Axiom C: Associate-created events are always visible to Admin.
 * Axiom D: Associates never see each other's events.
 */
export function eventsScope(user: { id: string; role: string }) {
  if (user.role === "ADMIN") {
    return {};
  }
  return {
    OR: [
      { createdById: user.id },
      { assignedAssociates: { some: { associateId: user.id } } },
      // Support legacy events mapped directly via associateId
      { associateId: user.id }
    ]
  };
}

/**
 * Returns the Prisma query condition to restrict Time Log visibility.
 * Axiom C: Associate-created entries are always visible to all Admins.
 * Axiom D: Associates never see each other's time logs.
 */
export function timeLogsScope(user: { id: string; role: string }) {
  if (user.role === "ADMIN") {
    return {};
  }
  return {
    associateId: user.id
  };
}
