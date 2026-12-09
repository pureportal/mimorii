import "../env.js";
import { issueRecoveryLink } from "./recovery-link.js";

const email = process.argv[2];
if (!email) {
  console.error("Usage: recover-account <email>");
  process.exit(2);
}

const link = await issueRecoveryLink(email);
if (link) {
  console.log(link);
} else {
  console.error(`No active account uses ${email}.`);
  process.exitCode = 1;
}
