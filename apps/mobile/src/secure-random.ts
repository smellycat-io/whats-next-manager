import { getRandomValues } from "expo-crypto";

// Cognito's SRP sign-in reads crypto.getRandomValues when it loads, and
// React Native has none. This hands it the phone's secure generator
// directly; react-native-get-random-values fell back to Math.random in
// Expo Go.
const scope = globalThis as { crypto?: Partial<Crypto> };
scope.crypto = { ...scope.crypto, getRandomValues: getRandomValues as Crypto["getRandomValues"] };
