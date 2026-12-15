const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// amazon-cognito-identity-js's React Native random-number source uses
// Math.random whenever __DEV__ is on (always, in Expo Go) and otherwise
// asks for native modules Expo Go doesn't have. Its SRP sign-in needs
// secure randomness, so that one file is swapped for expo-crypto's.
const COGNITO_UTILS = path.join("amazon-cognito-identity-js", "src", "utils");
const SECURE_RANDOM_VALUES = path.join(__dirname, "src", "cognito-random-values.ts");

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "./getRandomValues" && path.dirname(context.originModulePath).endsWith(COGNITO_UTILS)) {
    return { type: "sourceFile", filePath: SECURE_RANDOM_VALUES };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
