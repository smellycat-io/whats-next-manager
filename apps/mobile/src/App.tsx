import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { messageOf } from "life-dashboard-api-client";
import { SessionEndedScreen } from "./auth/SessionEndedScreen";
import { SignInScreen } from "./auth/SignInScreen";
import { TokenStore } from "./auth/token-store";
import { loadConfig } from "./config";
import { MainScreen } from "./MainScreen";
import { createServices, ServicesProvider, type Services } from "./services";
import { StatusMessage } from "./StatusMessage";
import { colors, spacing } from "./theme";

export function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.root}>
        <Startup />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const config = loadConfig();

/** Loads the saved sign-in, then shows sign-in or the app. */
function Startup() {
  const [services, setServices] = useState<Services | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  // Set when a call finds the sign-in can't be renewed; signing in again clears it.
  const [sessionEnded, setSessionEnded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if ("missing" in config) return;
    const configured = config;
    async function start() {
      try {
        const tokens = new TokenStore();
        await tokens.load();
        const started = createServices(configured, tokens);
        setSignedIn(await started.authSession.isSignedIn());
        started.api.onSessionEnded(() => setSessionEnded(true));
        setServices(started);
      } catch (startError) {
        setError(`Couldn't start: ${messageOf(startError)}`);
      }
    }
    void start();
  }, []);

  if ("missing" in config) {
    return <StatusMessage text={`apps/mobile/.env is missing ${config.missing.join(", ")}. See apps/mobile/README.md.`} error />;
  }
  if (error) return <StatusMessage text={error} error />;
  if (!services) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  function signOut() {
    services?.authSession.signOut();
    setSignedIn(false);
    setSessionEnded(false);
  }

  return (
    <ServicesProvider value={services}>
      {signedIn && sessionEnded ? <SessionEndedScreen onSignIn={signOut} /> : signedIn ? <MainScreen onSignOut={signOut} /> : <SignInScreen onSignedIn={() => setSignedIn(true)} />}
    </ServicesProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing.xs },
  centered: { flex: 1, justifyContent: "center" },
});
