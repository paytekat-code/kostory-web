export function hasRole(profile, allowedRoles = []) {
  return Boolean(profile && profile.status === "active" && allowedRoles.includes(profile.role));
}

export function canAccessBranch(profile, branchId) {
  if (!profile || profile.status !== "active") return false;
  if (profile.role === "owner" || profile.role === "admin_pusat") return true;
  return profile.role === "pengurus_cabang" &&
    Array.isArray(profile.assignedBranches) &&
    profile.assignedBranches.includes(branchId);
}
