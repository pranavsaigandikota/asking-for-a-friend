import type { MutationCtx } from "./_generated/server";

/** 22 letters from the browser's secure random source: 128 bits, not guessable. */
const SECRET = /^[A-Za-z0-9_-]{22}$/;
export const checkSecret = (secret: string) => {
  if (!SECRET.test(secret)) throw new Error("bad id");
};

async function code(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** There are no accounts. A browser proves something is its own with a secret, and we only store this one-way code of it. */
export async function ownerOf(secret: string): Promise<string> {
  checkSecret(secret);
  return code(`owner:${secret}`);
}

/**
 * The key in one post's private link. It's worked out from things only the server knows, so there's nothing extra to store.
 * It opens that post and nothing else.
 */
export const postKey = async (owner: string, post: string) => (await code(`post:${owner}:${post}`)).slice(0, 32);

export const today = () => Math.floor(Date.now() / 86_400_000);

/** One home or school, not one device: all of an IPv4 address, or the half of an IPv6 address that names the network. */
export const network = (ip: string) => (ip.includes(".") ? ip.slice(ip.lastIndexOf(":") + 1) : ip.split(":").slice(0, 4).join(":"));

/**
 * Which internet connection this came from, for limits only. The address itself is never stored. It's mixed with
 * a random value that is deleted the next day, and after that the code can't be traced back to anything.
 */
export async function connectionOf(ctx: MutationCtx): Promise<string | null> {
  const { ip } = await ctx.meta.getRequestMetadata();
  if (!ip) return null;
  const day = today();
  let salt = (await ctx.db.query("salts").withIndex("by_day", (q) => q.eq("day", day)).first())?.value;
  if (!salt) {
    salt = [...crypto.getRandomValues(new Uint8Array(16))].join(".");
    await ctx.db.insert("salts", { day, value: salt });
  }
  return code(`${salt}:${network(ip)}`);
}
