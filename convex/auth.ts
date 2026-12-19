import { components, internal } from "./_generated/api";
import { env } from "./_generated/server";
import { setupConvexAuth } from "@convex-dev/auth/server";
import { setupEmailMagicLink } from "@convex-dev/auth/methods/email-magic-link/server";
import { setupEmailPassword } from "@convex-dev/auth/methods/email-password/server";

const siteUrl = env.SITE_URL ?? "http://localhost:3000";
const from = `${env.SENDER_NAME ?? "Ark Intelligence"} <${env.SENDER_EMAIL}>`;

const auth = setupConvexAuth({ component: components.auth });
export const { signOut, refreshSession, isAuthenticated } = auth;

const emailSender = {
  kind: "resend" as const,
  sendEmail: components.resend.lib.sendEmail,
  apiKey: env.RESEND_API_KEY,
  from,
};

export const {
  signUpWithEmailPassword,
  completeSignUpWithEmailPassword,
  signInWithEmailPassword,
  changePassword,
  startChangeEmail,
  completeChangeEmail,
  startPasswordRecovery,
  checkPasswordRecovery,
  completePasswordRecovery,
} = setupEmailPassword(auth, {
  component: components.authEmail,
  passwordComponent: components.authPassword,
  emailSender,
  urls: {
    signUp: `${siteUrl}/auth/confirm?flow=signup`,
    changeEmail: `${siteUrl}/auth/confirm?flow=change-email`,
    recovery: `${siteUrl}/auth/confirm?flow=recovery`,
  },
}).attachUserCallbacks({
  createUser: internal.users.createUserEmailPassword,
});

export const { sendEmailMagicLink, signInWithEmailMagicLink } =
  setupEmailMagicLink(auth, {
    component: components.authEmail,
    emailSender,
    url: `${siteUrl}/auth/confirm?flow=magic`,
  }).attachUserCallbacks({
    createUser: internal.users.createUserEmailMagicLink,
  });
