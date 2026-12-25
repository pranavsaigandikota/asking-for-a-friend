/**
 * When a crowd changes the same counter in the same moment, Convex lets some of them through and turns the rest away with
 * nothing saved. A moment later there's room, so this tries twice more. The random wait keeps the crowd from coming back together.
 */
export async function again<T>(send: () => Promise<T>): Promise<T> {
  for (let left = 2; ; left--)
    try {
      return await send();
    } catch (error) {
      if (!left) throw error;
      await new Promise((done) => setTimeout(done, 150 + Math.random() * 900));
    }
}
