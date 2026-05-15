const express = require("express");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const TEACHER_PASSWORD = "7252";
const ROOM_CODES = ["SDG101", "SDG102", "SDG103", "SDG104", "SDG105"];
const STUDENTS_CSV_PATH = path.join(__dirname, "students.csv");
const SPECIAL_DUPLICATE_SDG_ID = 11;
const TEACHER_KEEPALIVE_INTERVAL_MS = 4 * 60 * 1000;

const SDGS = [
  { id: 1, title: "No Poverty" },
  { id: 2, title: "Zero Hunger" },
  { id: 3, title: "Good Health and Well-being" },
  { id: 4, title: "Quality Education" },
  { id: 5, title: "Gender Equality" },
  { id: 6, title: "Clean Water and Sanitation" },
  { id: 7, title: "Affordable and Clean Energy" },
  { id: 8, title: "Decent Work and Economic Growth" },
  { id: 9, title: "Industry, Innovation and Infrastructure" },
  { id: 10, title: "Reduced Inequalities" },
  { id: 11, title: "Sustainable Cities and Communities" },
  { id: 12, title: "Responsible Consumption and Production" },
  { id: 13, title: "Climate Action" },
  { id: 14, title: "Life Below Water" },
  { id: 15, title: "Life on Land" },
  { id: 16, title: "Peace, Justice and Strong Institutions" },
  { id: 17, title: "Partnerships for the Goals" }
];

function createRoom(code) {
  return {
    code,
    status: "waiting",
    teacherSocketId: null,
    openedAt: null,
    closedAt: null,
    participants: new Map(),
    takenSdgIds: new Set()
  };
}

const rooms = new Map(ROOM_CODES.map((code) => [code, createRoom(code)]));

function cleanCsvValue(value) {
  return String(value || "")
    .trim()
    .replace(/^"(.*)"$/, "$1")
    .trim();
}

function loadRoster() {
  if (!fs.existsSync(STUDENTS_CSV_PATH)) {
    return null;
  }

  const content = fs.readFileSync(STUDENTS_CSV_PATH, "utf8").trim();
  if (!content) {
    return null;
  }

  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return null;
  }

  const headers = lines[0].split(",").map((header) => cleanCsvValue(header).toUpperCase());
  const idIndex = headers.indexOf("ID");
  if (idIndex === -1) {
    return null;
  }

  const ids = [];
  for (const line of lines.slice(1)) {
    const values = line.split(",");
    const studentId = cleanCsvValue(values[idIndex]);
    if (studentId) {
      ids.push(studentId);
    }
  }

  return {
    ids,
    idSet: new Set(ids)
  };
}

function ensureParticipant(room, studentId) {
  if (!room.participants.has(studentId)) {
    room.participants.set(studentId, {
      studentId,
      name: "",
      joinedAt: null,
      selectedAt: null,
      assignedAt: null,
      assignedSdgId: null,
      assignmentSource: null,
      connectedSocketId: null
    });
  }

  return room.participants.get(studentId);
}

function assignSdg(room, participant, sdgId, source) {
  participant.assignedSdgId = sdgId;
  participant.assignmentSource = source;
  participant.assignedAt = Date.now();
  participant.selectedAt = source === "manual" ? participant.assignedAt : null;
  room.takenSdgIds.add(sdgId);
}

function formatParticipantForClient(participant) {
  return {
    studentId: participant.studentId,
    name: participant.name,
    joinedAt: participant.joinedAt,
    selectedAt: participant.selectedAt,
    assignedAt: participant.assignedAt,
    assignedSdgId: participant.assignedSdgId,
    assignmentSource: participant.assignmentSource
  };
}

function getExpectedStudentIds(room, roster) {
  if (roster?.ids?.length) {
    return roster.ids;
  }

  return Array.from(room.participants.keys());
}

function getAssignments(room) {
  return Array.from(room.participants.values())
    .filter((participant) => participant.assignedSdgId !== null)
    .sort((a, b) => {
      if (a.assignedAt && b.assignedAt) {
        return a.assignedAt - b.assignedAt;
      }
      if (a.assignedAt) {
        return -1;
      }
      if (b.assignedAt) {
        return 1;
      }
      return a.studentId.localeCompare(b.studentId);
    })
    .map((participant) => ({
      ...formatParticipantForClient(participant),
      sdgTitle: SDGS.find((sdg) => sdg.id === participant.assignedSdgId)?.title || ""
    }));
}

function getPendingParticipants(room, roster) {
  const expectedStudentIds = getExpectedStudentIds(room, roster);

  return expectedStudentIds
    .map((studentId) => {
      const participant = room.participants.get(studentId);
      if (participant?.assignedSdgId !== null) {
        return null;
      }

      return {
        studentId,
        name: participant?.name || "",
        joinedAt: participant?.joinedAt || null,
        status: participant?.joinedAt ? "Joined, not selected" : "Not joined yet"
      };
    })
    .filter(Boolean);
}

function getRoomState(room) {
  const roster = loadRoster();
  const expectedStudentIds = getExpectedStudentIds(room, roster);
  const participants = Array.from(room.participants.values())
    .sort((a, b) => {
      if (a.joinedAt && b.joinedAt) {
        return a.joinedAt - b.joinedAt;
      }
      if (a.joinedAt) {
        return -1;
      }
      if (b.joinedAt) {
        return 1;
      }
      return a.studentId.localeCompare(b.studentId);
    })
    .map(formatParticipantForClient);

  return {
    code: room.code,
    status: room.status,
    openedAt: room.openedAt,
    closedAt: room.closedAt,
    rosterLoaded: Boolean(roster),
    expectedCount: expectedStudentIds.length,
    joinedCount: Array.from(room.participants.values()).filter((participant) => participant.joinedAt).length,
    assignedCount: Array.from(room.participants.values()).filter(
      (participant) => participant.assignedSdgId !== null
    ).length,
    sdgs: SDGS.map((sdg) => ({
      ...sdg,
      takenBy: Array.from(room.participants.values()).find(
        (participant) => participant.assignedSdgId === sdg.id
      )
        ? {
            name: Array.from(room.participants.values()).find(
              (participant) => participant.assignedSdgId === sdg.id
            ).name,
            studentId: Array.from(room.participants.values()).find(
              (participant) => participant.assignedSdgId === sdg.id
            ).studentId
          }
        : null
    })),
    participants,
    assignments: getAssignments(room),
    pendingParticipants: getPendingParticipants(room, roster)
  };
}

function getRoomSummaries() {
  const roster = loadRoster();

  return ROOM_CODES.map((code) => {
    const room = rooms.get(code);
    const expectedStudentIds = getExpectedStudentIds(room, roster);

    return {
      code: room.code,
      status: room.status,
      expectedCount: expectedStudentIds.length,
      joinedCount: Array.from(room.participants.values()).filter((participant) => participant.joinedAt).length,
      assignedCount: Array.from(room.participants.values()).filter(
        (participant) => participant.assignedSdgId !== null
      ).length
    };
  });
}

function emitRoomState(room) {
  io.to(room.code).emit("room:update", getRoomState(room));
  broadcastRoomSummaries();
}

function broadcastRoomSummaries() {
  const summaries = getRoomSummaries();
  for (const socket of io.sockets.sockets.values()) {
    if (socket.data.isTeacher) {
      socket.emit("teacher:rooms", summaries);
    }
  }
}

function assignRandomToRemaining(room) {
  const roster = loadRoster();
  const expectedStudentIds = getExpectedStudentIds(room, roster);
  const availableSdgIds = SDGS.filter(
    (sdg) => sdg.id !== SPECIAL_DUPLICATE_SDG_ID && !room.takenSdgIds.has(sdg.id)
  ).map((sdg) => sdg.id);
  const unassignedParticipants = expectedStudentIds
    .map((studentId) => ensureParticipant(room, studentId))
    .filter((participant) => participant.assignedSdgId === null);
  const specialSdgAlreadyAssigned = Array.from(room.participants.values()).some(
    (participant) => participant.assignedSdgId === SPECIAL_DUPLICATE_SDG_ID
  );
  const specialSdgDuplicateCount = specialSdgAlreadyAssigned ? 1 : 2;

  for (let index = availableSdgIds.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [availableSdgIds[index], availableSdgIds[randomIndex]] = [
      availableSdgIds[randomIndex],
      availableSdgIds[index]
    ];
  }

  for (
    let index = 0;
    index < Math.min(specialSdgDuplicateCount, unassignedParticipants.length);
    index += 1
  ) {
    assignSdg(room, unassignedParticipants[index], SPECIAL_DUPLICATE_SDG_ID, "random");
  }

  for (const participant of unassignedParticipants.slice(specialSdgDuplicateCount)) {
    const randomSdgId = availableSdgIds.shift() || SDGS[Math.floor(Math.random() * SDGS.length)].id;
    assignSdg(room, participant, randomSdgId, "random");
  }
}

function assignLateRandomSdg(room, participant) {
  const availableSdgIds = SDGS.filter((sdg) => !room.takenSdgIds.has(sdg.id)).map((sdg) => sdg.id);
  const randomSdgId = availableSdgIds.length
    ? availableSdgIds[Math.floor(Math.random() * availableSdgIds.length)]
    : SDGS[Math.floor(Math.random() * SDGS.length)].id;

  assignSdg(room, participant, randomSdgId, "late-random");
}

function resetRoom(room) {
  room.status = "waiting";
  room.teacherSocketId = null;
  room.openedAt = null;
  room.closedAt = null;
  room.participants = new Map();
  room.takenSdgIds = new Set();
}

app.use(express.static(path.join(__dirname, "public")));

io.on("connection", (socket) => {
  socket.on("teacher:login", ({ password }, ack) => {
    if (String(password || "").trim() !== TEACHER_PASSWORD) {
      ack?.({ ok: false, message: "Incorrect password." });
      return;
    }

    socket.data.isTeacher = true;
    ack?.({ ok: true, rooms: getRoomSummaries() });
  });

  socket.on("teacher:select-room", ({ roomCode }, ack) => {
    if (!socket.data.isTeacher) {
      ack?.({ ok: false, message: "Teacher access required." });
      return;
    }

    const room = rooms.get((roomCode || "").toUpperCase());
    if (!room) {
      ack?.({ ok: false, message: "Invalid room code." });
      return;
    }

    if (socket.data.teacherRoomCode) {
      socket.leave(socket.data.teacherRoomCode);
    }

    room.teacherSocketId = socket.id;
    socket.data.teacherRoomCode = room.code;
    socket.join(room.code);
    ack?.({ ok: true, room: getRoomState(room) });
    broadcastRoomSummaries();
  });

  socket.on("teacher:open-room", ({ roomCode }, ack) => {
    if (!socket.data.isTeacher) {
      ack?.({ ok: false, message: "Teacher access required." });
      return;
    }

    const room = rooms.get((roomCode || "").toUpperCase());
    if (!room) {
      ack?.({ ok: false, message: "Invalid room code." });
      return;
    }

    if (room.status === "open") {
      ack?.({ ok: false, message: "This room is already open." });
      return;
    }

    if (room.status === "closed") {
      ack?.({ ok: false, message: "Reset this room before opening it again." });
      return;
    }

    room.status = "open";
    room.openedAt = Date.now();
    room.closedAt = null;
    emitRoomState(room);
    ack?.({ ok: true, room: getRoomState(room) });
  });

  socket.on("teacher:close-room", ({ roomCode }, ack) => {
    if (!socket.data.isTeacher) {
      ack?.({ ok: false, message: "Teacher access required." });
      return;
    }

    const room = rooms.get((roomCode || "").toUpperCase());
    if (!room) {
      ack?.({ ok: false, message: "Invalid room code." });
      return;
    }

    if (room.status !== "open") {
      ack?.({ ok: false, message: "Only open rooms can be closed." });
      return;
    }

    assignRandomToRemaining(room);
    room.status = "closed";
    room.closedAt = Date.now();
    emitRoomState(room);
    ack?.({ ok: true, room: getRoomState(room) });
  });

  socket.on("teacher:keepalive", ({ roomCode }, ack) => {
    if (!socket.data.isTeacher) {
      ack?.({ ok: false, message: "Professor access required." });
      return;
    }

    const room = rooms.get((roomCode || "").toUpperCase());
    if (!room) {
      ack?.({ ok: false, message: "Invalid room code." });
      return;
    }

    ack?.({
      ok: true,
      status: room.status,
      serverTime: Date.now(),
      intervalMs: TEACHER_KEEPALIVE_INTERVAL_MS
    });
  });

  socket.on("teacher:reset-room", ({ roomCode }, ack) => {
    if (!socket.data.isTeacher) {
      ack?.({ ok: false, message: "Teacher access required." });
      return;
    }

    const room = rooms.get((roomCode || "").toUpperCase());
    if (!room) {
      ack?.({ ok: false, message: "Invalid room code." });
      return;
    }

    resetRoom(room);
    emitRoomState(room);
    ack?.({ ok: true, room: getRoomState(room) });
  });

  socket.on("student:join", ({ roomCode, name, studentId }, ack) => {
    const room = rooms.get((roomCode || "").toUpperCase());
    if (!room) {
      ack?.({ ok: false, message: "Room code not found." });
      return;
    }

    const trimmedName = String(name || "").trim();
    const trimmedStudentId = String(studentId || "").trim();
    const roster = loadRoster();

    if (!trimmedName || !trimmedStudentId) {
      ack?.({ ok: false, message: "Name and ID number are required." });
      return;
    }

    if (roster && !roster.idSet.has(trimmedStudentId)) {
      ack?.({ ok: false, message: "That ID number is not in the approved student list." });
      return;
    }

    if (room.status === "closed" && !room.participants.has(trimmedStudentId)) {
      ack?.({ ok: false, message: "This room is closed." });
      return;
    }

    const participant = ensureParticipant(room, trimmedStudentId);
    participant.name = trimmedName;
    participant.joinedAt = participant.joinedAt || Date.now();
    participant.connectedSocketId = socket.id;

    if (room.status === "open" && room.takenSdgIds.size >= SDGS.length && participant.assignedSdgId === null) {
      assignLateRandomSdg(room, participant);
    }

    socket.join(room.code);
    socket.data.roomCode = room.code;
    socket.data.studentId = trimmedStudentId;

    ack?.({ ok: true, room: getRoomState(room), studentId: trimmedStudentId });
    emitRoomState(room);
  });

  socket.on("student:pick", ({ roomCode, sdgId }, ack) => {
    const room = rooms.get((roomCode || "").toUpperCase());
    if (!room) {
      ack?.({ ok: false, message: "Room not found." });
      return;
    }

    if (room.status !== "open") {
      ack?.({ ok: false, message: "This room is not open for selection." });
      return;
    }

    const studentId = socket.data.studentId;
    const participant = studentId ? room.participants.get(studentId) : null;

    if (!participant || participant.connectedSocketId !== socket.id) {
      ack?.({ ok: false, message: "Student not active in this room." });
      return;
    }

    if (participant.assignedSdgId !== null) {
      ack?.({ ok: false, message: "You already have an SDG." });
      return;
    }

    if (room.takenSdgIds.size >= SDGS.length) {
      ack?.({
        ok: false,
        message: "You are too late. All the SDGs are already taken."
      });
      return;
    }

    const parsedSdgId = Number(sdgId);
    const sdgExists = SDGS.some((sdg) => sdg.id === parsedSdgId);
    if (!sdgExists) {
      ack?.({ ok: false, message: "Invalid SDG." });
      return;
    }

    if (room.takenSdgIds.has(parsedSdgId)) {
      ack?.({ ok: false, message: "Someone already picked that SDG." });
      return;
    }

    assignSdg(room, participant, parsedSdgId, "manual");
    emitRoomState(room);
    ack?.({ ok: true });
  });

  socket.on("disconnect", () => {
    if (socket.data.teacherRoomCode) {
      const room = rooms.get(socket.data.teacherRoomCode);
      if (room && room.teacherSocketId === socket.id) {
        room.teacherSocketId = null;
      }
    }

    if (socket.data.roomCode && socket.data.studentId) {
      const room = rooms.get(socket.data.roomCode);
      const participant = room?.participants.get(socket.data.studentId);
      if (participant && participant.connectedSocketId === socket.id) {
        participant.connectedSocketId = null;
      }
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(`SDG app running at http://${HOST}:${PORT}`);
});
