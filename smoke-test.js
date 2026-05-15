const { io } = require("socket.io-client");

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3000";
const ROOM_CODE = "SDG101";

function waitForEvent(socket, eventName, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timed out waiting for ${eventName}`));
    }, timeoutMs);

    socket.once(eventName, (payload) => {
      clearTimeout(timeout);
      resolve(payload);
    });
  });
}

function emitWithAck(socket, eventName, payload) {
  return new Promise((resolve) => {
    socket.emit(eventName, payload, resolve);
  });
}

async function main() {
  const teacher = io(BASE_URL);
  const student = io(BASE_URL);

  try {
    await Promise.all([waitForEvent(teacher, "connect"), waitForEvent(student, "connect")]);

    const loginResponse = await emitWithAck(teacher, "teacher:login", { password: "7252" });
    if (!loginResponse?.ok) {
      throw new Error(`Teacher login failed: ${loginResponse?.message || "unknown error"}`);
    }

    const selectResponse = await emitWithAck(teacher, "teacher:select-room", { roomCode: ROOM_CODE });
    if (!selectResponse?.ok) {
      throw new Error(`Teacher room select failed: ${selectResponse?.message || "unknown error"}`);
    }

    if (selectResponse.room.status === "closed") {
      const resetResponse = await emitWithAck(teacher, "teacher:reset-room", { roomCode: ROOM_CODE });
      if (!resetResponse?.ok) {
        throw new Error(`Teacher room reset failed: ${resetResponse?.message || "unknown error"}`);
      }
    }

    const joinResponse = await emitWithAck(student, "student:join", {
      roomCode: ROOM_CODE,
      name: "Test Student",
      studentId: "42"
    });
    if (!joinResponse?.ok) {
      throw new Error(`Student join failed: ${joinResponse?.message || "unknown error"}`);
    }

    const openResponse = await emitWithAck(teacher, "teacher:open-room", { roomCode: ROOM_CODE });
    if (!openResponse?.ok) {
      throw new Error(`Teacher open room failed: ${openResponse?.message || "unknown error"}`);
    }

    const updateAfterPick = waitForEvent(student, "room:update");
    const pickResponse = await emitWithAck(student, "student:pick", { roomCode: ROOM_CODE, sdgId: 1 });
    if (!pickResponse?.ok) {
      throw new Error(`Student pick failed: ${pickResponse?.message || "unknown error"}`);
    }

    const pickedUpdate = await updateAfterPick;
    const myEntry = pickedUpdate.participants.find((entry) => entry.studentId === "42");
    if (!myEntry || myEntry.assignedSdgId !== 1) {
      throw new Error("Student did not receive the expected SDG after picking.");
    }

    const closeResponse = await emitWithAck(teacher, "teacher:close-room", { roomCode: ROOM_CODE });
    if (!closeResponse?.ok) {
      throw new Error(`Teacher close room failed: ${closeResponse?.message || "unknown error"}`);
    }

    if (closeResponse.room.status !== "closed") {
      throw new Error("Room did not enter the closed state.");
    }

    console.log("Smoke test passed.");
  } finally {
    teacher.close();
    student.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
