// Stands in for amazon-cognito-identity-js's own getRandomValues on the
// phone (see metro.config.js), so its sign-in draws on the phone's secure
// random generator.
export { getRandomValues as default } from "expo-crypto";
