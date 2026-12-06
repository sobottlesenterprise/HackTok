import { Redirect } from 'expo-router';

/** Old link to "your account": now the Profile tab. */
export default function MyAccount() {
  return <Redirect href="/profile" />;
}
