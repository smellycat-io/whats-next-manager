import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { RESEND_WAIT_SECONDS, emailProblem, requestPasswordLink, type PasswordLinkOutcome } from "life-dashboard-auth";
import { Button } from "../Button";
import { TextLink } from "../dashboard/Card";
import { Heading } from "../Heading";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { TextField } from "../TextField";
import { colors, spacing } from "../theme";

interface ForgotPasswordScreenProps {
  /** As typed on sign-in, if anything was. */
  initialEmail: string;
  onBack: () => void;
}

/**
 * Its own screen for a link that sets a new password, away from signing in.
 * The phone's Cognito client hides whether an account has the email
 * (PreventUserExistenceErrors), so a sent link is worded "If … has an account".
 */
export function ForgotPasswordScreen({ initialEmail, onBack }: ForgotPasswordScreenProps) {
  const { authSession } = useServices();
  const [email, setEmail] = useState(initialEmail);
  const [outcome, setOutcome] = useState<PasswordLinkOutcome | null>(null);
  const [sending, setSending] = useState(false);
  // After a link goes out, "Send again" waits a few seconds.
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaiting(false), RESEND_WAIT_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [waiting]);

  async function send() {
    const problem = emailProblem(email);
    if (problem) {
      setOutcome({ sent: false, text: problem });
      return;
    }
    setSending(true);
    const result = await requestPasswordLink((address) => authSession.sendPasswordLink(address), email, false);
    setOutcome(result);
    setWaiting(result.sent);
    setSending(false);
  }

  return (
    <View style={styles.screen}>
      <TextLink label="‹ Back to sign in" onPress={onBack} />
      <Heading level={1} style={styles.title}>Forgot password</Heading>
      <Text style={styles.text}>Enter your email and we'll send you a link to set a new password.</Text>
      <TextField
        placeholder="Email"
        value={email}
        onChangeText={(text) => {
          setEmail(text);
          setOutcome(null);
        }}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        onSubmitEditing={() => void send()}
        autoFocus
      />
      {outcome && <StatusMessage text={outcome.text} error={!outcome.sent} />}
      <Button label={sending ? "Sending…" : outcome?.sent ? "Send again" : "Send reset link"} onPress={() => void send()} disabled={sending || waiting} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Top-aligned and plain, unlike sign-in's centred screen, so it doesn't read as signing in.
  screen: { flex: 1, padding: spacing.xl, paddingTop: spacing.xl * 3, gap: spacing.lg },
  title: { fontSize: 22, fontWeight: "700", color: colors.text },
  text: { color: colors.text },
});
