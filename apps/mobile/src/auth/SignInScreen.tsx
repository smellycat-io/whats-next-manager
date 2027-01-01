import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { isUnconfirmed } from "life-dashboard-auth";
import { messageOf } from "life-dashboard-api-client";
import { Button } from "../Button";
import { TextLink } from "../TextLink";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { TextField } from "../TextField";
import { colors, spacing } from "../theme";
import { Heading } from "../Heading";
import { ForgotPasswordScreen } from "./ForgotPasswordScreen";

/**
 * Email and password sign-in; Forgot password? opens its own screen.
 * Accounts are made and verified in the web app, whose links the emails open.
 */
export function SignInScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const { authSession } = useServices();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The Forgot password screen, which starts from the email typed here.
  const [forgotPassword, setForgotPassword] = useState(false);
  // Two-step sign-in: the password was right, and the authenticator code is next.
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState("");

  async function signIn() {
    setSigningIn(true);
    setError(null);
    try {
      if (needsCode) await authSession.confirmSignInCode(code);
      else if ((await authSession.signIn(email.trim(), password)) === "code-needed") {
        setNeedsCode(true);
        setSigningIn(false);
        return;
      }
      onSignedIn();
    } catch (signInError) {
      setError(isUnconfirmed(signInError) ? "Verify your account first, with the link we emailed you." : messageOf(signInError));
      setSigningIn(false);
    }
  }

  if (forgotPassword) return <ForgotPasswordScreen initialEmail={email.trim()} onBack={() => setForgotPassword(false)} />;

  if (needsCode) {
    return (
      <View style={styles.screen}>
        <Heading level={1} style={styles.title}>What's Next</Heading>
        <Text>Enter the 6-digit code from your authenticator app.</Text>
        <TextField placeholder="Code" value={code} onChangeText={setCode} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" onSubmitEditing={() => void signIn()} />
        {error && <StatusMessage text={error} error />}
        <Button label={signingIn ? "Checking…" : "Sign in"} onPress={() => void signIn()} disabled={signingIn || code.trim().length !== 6} />
        <Button
          label="Back"
          onPress={() => {
            setNeedsCode(false);
            setCode("");
            setError(null);
          }}
          quiet
        />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <Heading level={1} style={styles.title}>What's Next</Heading>
      <TextField
        placeholder="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
      />
      <TextField
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={() => void signIn()}
      />
      <TextLink label="Forgot password?" onPress={() => setForgotPassword(true)} />
      {error && <StatusMessage text={error} error />}
      <Button label={signingIn ? "Signing in…" : "Sign in"} onPress={() => void signIn()} disabled={signingIn || !email || !password} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", padding: spacing.xl, gap: spacing.md },
  title: { fontSize: 28, fontWeight: "700", color: colors.text, marginBottom: spacing.md },
});
