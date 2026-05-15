# SDG Fastest Finger App

This is a basic realtime classroom app for assigning SDG presentation topics using fixed room codes and teacher-controlled room opening/closing.

## Current Flow

- There are 5 predefined room codes:
  - `SDG101`
  - `SDG102`
  - `SDG103`
  - `SDG104`
  - `SDG105`
- Students can be told their room code in advance.
- Students join with:
  - room code
  - name
  - ID number
- If the teacher has not opened the room yet, students stay in a waiting room.
- The teacher opens the room manually when ready.
- As soon as the room opens, students can start picking SDGs immediately.
- The first student to click an SDG gets it.
- Once an SDG is taken, it is locked for everyone else.
- The teacher can see:
  - who joined
  - when they joined
  - who selected an SDG
  - when they selected it
  - which students are still pending
- When the teacher closes the room:
  - all remaining unassigned students get random SDGs
  - the teacher can download the final results as CSV

## Teacher Access

- Open: `http://127.0.0.1:3000/teacher.html`
- Teacher password: `7252`

After entering the password, the teacher can:

- view any of the 5 predefined rooms
- open a waiting room
- close an open room
- reset a closed/waiting room for reuse
- download the final assignment CSV after the room is closed

## Optional `students.csv`

You said you will add a file later called `students.csv` in the project root.

Expected format:

```csv
ID
101
102
103
```

Behavior when `students.csv` exists:

- only IDs in that file are allowed to join
- the teacher sees pending students based on that full list
- when the room closes, any listed student who still does not have an SDG gets one randomly
- the CSV export includes both:
  - students who selected manually
  - students who were assigned randomly at close

If `students.csv` is not present yet, the app still works, but it only knows about students who actually joined.

## Requirements

- Node.js 18+ recommended
- npm

## Install

```bash
npm install
```

## Start Locally

```bash
npm start
```

App URL:

```text
http://127.0.0.1:3000
```

## Pages

- Home: `http://127.0.0.1:3000/`
- Teacher: `http://127.0.0.1:3000/teacher.html`
- Student: `http://127.0.0.1:3000/student.html`

## Local Test Steps

1. Run `npm start`.
2. Open the teacher page.
3. Enter the teacher password: `7252`.
4. Choose a room like `SDG101`.
5. Click `View Room`.
6. Open one or more student tabs/windows.
7. On each student page, enter:
   - the same room code
   - a name
   - an ID number
8. Confirm students see the waiting-room message.
9. On the teacher page, click `Open Room`.
10. Confirm all joined students immediately move to the SDG selection screen.
11. On different student tabs, click SDGs quickly.
12. Confirm:
    - first click wins
    - taken SDGs become unavailable
    - teacher sees selected students and pending students separately
13. On the teacher page, click `Close Room`.
14. Confirm any remaining students get random SDGs.
15. Click `Download CSV`.
16. Confirm the CSV includes manual and random assignments.

## Reusing A Room

If you want to use the same fixed room again:

1. Open the teacher page
2. Select that room
3. Click `Reset Room`
4. Open it again when ready

## Automated Smoke Test

Start the app in one terminal:

```bash
npm start
```

Then run this in another terminal:

```bash
npm run smoke
```

Expected result:

```text
Smoke test passed.
```

## Current Limitations

- The UI is intentionally basic for now.
- Room data is in memory only.
- Restarting the server clears all room state.
- The `students.csv` parser currently expects a simple CSV with an `ID` column.
- Teacher password is hardcoded right now as `7252`.

## Main Files

- [`server.js`](./server.js): backend server and room logic
- [`public/teacher.html`](./public/teacher.html): teacher screen
- [`public/student.html`](./public/student.html): student screen
- [`public/teacher.js`](./public/teacher.js): teacher frontend logic
- [`public/student.js`](./public/student.js): student frontend logic
- [`public/styles.css`](./public/styles.css): basic styling
- [`smoke-test.js`](./smoke-test.js): automated smoke test
