import AsyncStorage from "@react-native-async-storage/async-storage";
import type { TokenStorage } from "life-dashboard-auth";

// Keeps the tokens apart from anything else the app saves.
const KEY_PREFIX = "auth:";

/**
 * Cognito's tokens, kept in AsyncStorage so a session survives restarts.
 * Cognito reads its storage synchronously and AsyncStorage answers
 * asynchronously, so the saved tokens are read into memory once, by load,
 * before signing in is checked, and every change goes to both.
 */
export class TokenStore implements TokenStorage {
  private readonly items = new Map<string, string>();

  async load(): Promise<void> {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(KEY_PREFIX));
    for (const [key, value] of await AsyncStorage.multiGet(keys)) {
      if (value !== null) this.items.set(key.slice(KEY_PREFIX.length), value);
    }
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, value);
    persist(AsyncStorage.setItem(KEY_PREFIX + key, value));
  }

  removeItem(key: string): void {
    this.items.delete(key);
    persist(AsyncStorage.removeItem(KEY_PREFIX + key));
  }

  clear(): void {
    const keys = [...this.items.keys()].map((key) => KEY_PREFIX + key);
    this.items.clear();
    persist(AsyncStorage.multiRemove(keys));
  }
}

// Cognito can't wait for a write, so a failed one only means signing in
// again after the next restart; it's reported rather than thrown.
function persist(write: Promise<void>): void {
  write.catch((error: unknown) => console.warn("Couldn't save the sign-in:", error));
}
