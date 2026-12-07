/** Form field names for an entry's extra fields, shared by the form and the server that reads it. */
export const typeFieldName = (key: string) => `type:${key}`;
export const categoryFieldName = (slug: string, key: string) => `cat:${slug}:${key}`;
export const agencyRoleName = (agencyId: number) => `agency_role:${agencyId}`;
