// Must load before anything that reaches amazon-cognito-identity-js.
import "./src/secure-random";
import { registerRootComponent } from "expo";
import { App } from "./src/App";

registerRootComponent(App);
