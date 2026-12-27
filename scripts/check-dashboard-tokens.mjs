// Dependency-free palette scan for the JamSet theme: every layout, view, and component except
// `ui/button.tsx`, which keeps the shadcn registry values.
// Exits 0 when the scanned files are clean, and 1 when a hardcoded value is found.
// node scripts/check-dashboard-tokens.mjs

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const files = [
  "src/layouts/AppLayout.astro",
  "src/layouts/FocusLayout.astro",
  "src/layouts/Layout.astro",
  "src/pages/account/name.astro",
  "src/pages/auth/confirm-email.astro",
  "src/pages/auth/signin.astro",
  "src/pages/auth/signup.astro",
  "src/pages/bands/[id].astro",
  "src/pages/bands/[id]/rate.astro",
  "src/pages/dashboard.astro",
  "src/pages/dev/dashboard-states.astro",
  "src/pages/invite/[token].astro",
  "src/components/AppNav.astro",
  "src/components/AppNavPanel.astro",
  "src/components/Banner.astro",
  "src/components/SavedToast.tsx",
  "src/components/auth/NameField.tsx",
  "src/components/auth/NameForm.tsx",
  "src/components/auth/SignInForm.tsx",
  "src/components/auth/SignUpForm.tsx",
  "src/components/bands/AddSongForm.tsx",
  "src/components/bands/BackToBandLink.tsx",
  "src/components/bands/BandRow.astro",
  "src/components/bands/CancelRoundButton.tsx",
  "src/components/bands/CreateBandForm.tsx",
  "src/components/bands/EmptyBands.astro",
  "src/components/bands/InviteLink.tsx",
  "src/components/bands/NextStep.astro",
  "src/components/bands/NoVotingRound.tsx",
  "src/components/bands/NotVotingInRound.astro",
  "src/components/bands/PoolHeader.astro",
  "src/components/bands/RateSongs.tsx",
  "src/components/bands/RatingScale.tsx",
  "src/components/bands/RemoveSongButton.tsx",
  "src/components/bands/RoundMemberButton.tsx",
  "src/components/bands/RoundMembers.astro",
  "src/components/bands/SetlistCard.astro",
  "src/components/bands/SetlistReady.tsx",
  "src/components/bands/SetlistSizeCard.astro",
  "src/components/bands/SetlistSizeForm.tsx",
  "src/components/bands/SongLink.astro",
  "src/components/bands/SongPool.astro",
  "src/components/bands/StartRoundButton.tsx",
  "src/components/bands/VotingRoundStrip.astro",
  "src/components/bands/WaitingRound.astro",
  "src/components/forms/FormField.tsx",
  "src/components/forms/PasswordToggle.tsx",
  "src/components/forms/ServerError.tsx",
  "src/components/forms/SubmitButton.tsx",
  "src/components/forms/form-button.ts",
  "src/components/ui/card.tsx",
  "src/components/ui/sonner.tsx",
  "src/components/ui/tooltip.tsx",
];

// 10x-ui hardcoded-value scan.
const pattern =
  /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|oklch\(|-\[[0-9.]+(px|rem)\]|\b(bg|text|border|ring|outline|from|via|to|fill|stroke|shadow|divide)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)\b/g;

let hits = 0;

for (const relativePath of files) {
  const source = readFileSync(join(root, relativePath), "utf8");
  const lines = source.split("\n");

  for (const [index, line] of lines.entries()) {
    pattern.lastIndex = 0;
    const matches = line.match(pattern);
    if (!matches) continue;

    for (const match of matches) {
      hits += 1;
      console.error(`${relativePath}:${index + 1}: ${match}`);
    }
  }
}

process.exit(hits > 0 ? 1 : 0);
