# Demonstration steps

For whoever presents MySide. It takes about three minutes and needs no network.

**Before:** stop the server, delete `apps/api/data` to start from the original orders, then run
`npm run build` and `npm start`. Open <http://127.0.0.1:3000> in two browser profiles, or in one normal and
one private window, side by side. Say that no AI model interprets requests yet; everything calculated is real.

1. **Two people, one set of orders.** Choose "Open the workspace" and sign in as Owner in one window and Baker in the other. Both see 14
   cookies to bake.
2. **A risky request.** As the baker, choose "Only show full trays". Two cookies for John, due in 20 minutes,
   would be hidden, so there is no way to keep this view.
3. **The safer version.** Choose "Show the safer version": all 14 are visible. Keep it. The owner's view has
   not changed.
4. **Real work.** As the baker, choose "Mark as baked" on Tray 1 and confirm. Both windows
   say "Just baked: 4 cookies for Sarah and 2 cookies for John", the owner's within a few seconds. The owner still has
   the table, now with John at 2 of 10.
5. **Anyone's language.** Switch to Arabic and the dark theme.
6. **Not only a bakery.** Open Tasks and choose "Show my tasks as cards, urgent ones first".

If something goes wrong, reload: views and orders are stored. To start again, repeat the reset above.
