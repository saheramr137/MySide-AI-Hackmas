# Demonstration steps

For whoever presents MySide AI. It takes about four minutes. Everything on the screen is made up, and says so.

**Before:** open the app and choose "Try the live demo", in English and the light theme. Choose "Owner" at the top, and then "Open the team
operator's screen in a new tab", so that both are side by side. Visitors get a new demonstration in a new private window.

On your own machine, run `npm run build`, then start the server with `VISITOR_DEMOS=5` and open <http://127.0.0.1:3000>. Without a Gemini key, the
panel says "No AI model here": use the example buttons, and leave out steps 7 and 8. The answers are calculated either way.

**One person, any kind of data**

1. **Tables from different kinds of work.** Open Data: expenses, freelance clients, campaigns, properties, recruitment, invoices, shipments and software issues.
   Open one, and choose a suggested question. The answer names the records it used, and how it was calculated.
2. **Ask further.** Choose what is offered under the answer. Keep the answer: it is calculated again from the current records each time it is opened.
3. **What a real account looks like.** Say that a new personal account starts empty. It has none of these examples, and nobody else sees what a person imports.

**A team, the same records**

4. **Two people, one set of orders.** Both see 14 units to complete.
5. **A risky request.** As the team operator, ask "Only show full batches of six". Two units for John, due in 20 minutes, would be hidden, so
   there is no way to keep this view. Choose "Show the safer version": all 14 are visible. Keep it. The owner's view has not changed.
6. **Real work.** As the team operator, choose "Mark as completed" on Batch 1 and confirm. Both windows say "Just completed: 4 units for Sarah and 2
   units for John", the owner's within a few seconds. The owner still has the table, now with John at 2 of 10.
7. **Memory, only when confirmed.** Open Tasks and say "I always prefer cards". Choose "Remember". Settings shows it, and "Forget" removes it.
8. **Only for now.** Ask for "a table, just this time". "Back to my view" returns to the saved one.
9. **Anyone's language.** Switch to Arabic and the dark theme. Requests work in both languages either way.

If something goes wrong, reload: views, memory and orders are stored. To start again, the owner chooses Settings, "Reset the example records". What people
confirmed in their settings stays.
