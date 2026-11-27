import { auth, clerkClient } from '@clerk/nextjs/server';

export async function isAdminUser(userId?: string | null): Promise<boolean> {
  if (!userId) return false;
  try {
    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    const metadata = user.publicMetadata || {};
    return metadata.role === 'admin' || metadata.isAdmin === true;
  } catch {
    return false;
  }
}

export async function requireAdmin(): Promise<{ userId: string } | null> {
  const { userId } = await auth();
  if (!userId) return null;
  const admin = await isAdminUser(userId);
  if (!admin) return null;
  return { userId };
}
