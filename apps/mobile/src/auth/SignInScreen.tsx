import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { isUnconfirmed } from "life-dashboard-auth";
import { Button } from "../Button";
import { messageOf } from "../errors";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { TextField } from "../TextField";
import { colors, spacing } from "../theme";
import { Heading } from "../Heading";

/**
 * Email and password sign-in, or a link to set a password. Accounts are
 * made and verified in the web app, whose links the emails open.
 */
export function SignInScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const { authSession } = useServices();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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

  async function sendPasswordLink() {
    const address = email.trim();
    if (!address) {
      setError("Enter your email first.");
      return;
    }
    setError(null);
    try {
      await authSession.sendPasswordLink(address);
      setNotice(`Check ${address} for a link to set your password.`);
    } catch (sendError) {
      setError(messageOf(sendError));
    }
  }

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
      {error && <StatusMessage text={error} error />}
      {notice && <StatusMessage text={notice} />}
      <Button label={signingIn ? "Signing in…" : "Sign in"} onPress={() => void signIn()} disabled={signingIn || !email || !password} />
      <Button label="Forgot your password? Email me a link" onPress={() => void sendPasswordLink()} quiet />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", padding: spacing.xl, gap: spacing.md },
  title: { fontSize: 28, fontWeight: "700", color: colors.text, marginBottom: spacing.md },
});
