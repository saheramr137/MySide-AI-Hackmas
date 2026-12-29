# Demonstration steps

For whoever presents MySide. It takes about three minutes.

**Before:** open the app in two browser profiles, or in one normal and one private window, side by side. Sign in as the owner in one and as
the baker in the other. As the owner, choose Settings, "Reset the example records". With real accounts, the baker also chooses "Restore original view" if it is offered:
the reset leaves other people's views as they are.

On your own machine, run `npm run build` and `npm start`, and open <http://127.0.0.1:3000>. Without a Gemini key there, the
panel says "No AI model here": use the example buttons, and leave out steps 5 and 6.

1. **Two people, one set of orders.** Both see 14 cookies to bake.
2. **A risky request.** As the baker, ask "Only show full trays of six". Two cookies for John, due in 20 minutes, would be hidden, so
   there is no way to keep this view.
3. **The safer version.** Choose "Show the safer version": all 14 are visible. Keep it. The owner's view has not changed.
4. **Real work.** As the baker, choose "Mark as baked" on Tray 1 and confirm. Both windows say "Just baked: 4 cookies for Sarah and 2
   cookies for John", the owner's within a few seconds. The owner still has the table, now with John at 2 of 10.
5. **Memory, only when confirmed.** Open Tasks and say "I always prefer cards". Choose "Remember". Settings shows it, and "Forget" removes it.
6. **Only for now.** Ask for "a table, just this time". "Back to my view" returns to the saved one.
7. **Anyone's language.** Switch to Arabic and the dark theme. Requests work in both languages either way.

If something goes wrong, reload: views, memory and orders are stored. To start again, the owner resets the example records. What people
confirmed in their settings stays.
