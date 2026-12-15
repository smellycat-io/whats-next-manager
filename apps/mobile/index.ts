// Cognito's sign-in looks for crypto.getRandomValues when it loads, and
// React Native has none, so this polyfill must load before anything else.
import "react-native-get-random-values";
import { registerRootComponent } from "expo";
import { App } from "./src/App";

registerRootComponent(App);
