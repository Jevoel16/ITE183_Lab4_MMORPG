# Contributing (group members)

1. Fork `MirkoLouis/ITE183_Lab4_MMORPG` on GitHub and clone your fork. Add the group repo as a second remote:

   ```bash
   git remote add upstream https://github.com/MirkoLouis/ITE183_Lab4_MMORPG.git
   ```

2. Before each change, bring `main` up to date and branch from it:

   ```bash
   git switch main
   git pull upstream main
   git switch -c <type>/<short-description>   # e.g. feat/new-room, fix/arena-countdown
   ```

3. Game content (items, rooms, quests, monsters) belongs in `server/gameData.js`, and new network events go through `public/js/network.js`.
4. Run `npm test`, then try it locally with two browser windows to check multiplayer behaviour.
5. Push the branch to your fork and open a pull request into `MirkoLouis/ITE183_Lab4_MMORPG` `main` that says what changed and how you tested it.
