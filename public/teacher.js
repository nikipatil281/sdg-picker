const socket = io();

const teacherLoginForm = document.getElementById("teacher-login-form");
const teacherPasswordInput = document.getElementById("teacher-password-input");
const teacherConsole = document.getElementById("teacher-console");
const roomSelect = document.getElementById("room-select");
const viewRoomButton = document.getElementById("view-room-button");
const openRoomButton = document.getElementById("open-room-button");
const closeRoomButton = document.getElementById("close-room-button");
const resetRoomButton = document.getElementById("reset-room-button");
const downloadCsvButton = document.getElementById("download-csv-button");
const roomSummaries = document.getElementById("room-summaries");
const teacherRoomPanel = document.getElementById("teacher-room-panel");
const roomCodeEl = document.getElementById("room-code");
const roomStatusText = document.getElementById("room-status-text");
const expectedCountEl = document.getElementById("expected-count");
const joinedCountEl = document.getElementById("joined-count");
const assignedCountEl = document.getElementById("assigned-count");
const teacherAssignments = document.getElementById("teacher-assignments");
const teacherPending = document.getElementById("teacher-pending");

let latestRoomState = null;
let latestRoomSummaries = [];
const BANGALORE_TIMEZONE = "Asia/Kolkata";
const KEEPALIVE_INTERVAL_MS = 4 * 60 * 1000;
let keepaliveTimerId = null;

function formatTime(timestamp) {
  return timestamp ? formatIndianDateTime(timestamp) : "-";
}

function formatIndianDateTime(timestamp) {
  if (!timestamp) {
    return "";
  }

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: BANGALORE_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(new Date(timestamp));
}

function renderList(container, items, renderItem, emptyText) {
  if (!items.length) {
    container.className = "list empty-box";
    container.textContent = emptyText;
    return;
  }

  container.className = "list";
  container.innerHTML = items.map(renderItem).join("");
}

function statusLabel(status) {
  if (status === "waiting") return "Waiting";
  if (status === "open") return "Open for selection";
  if (status === "closed") return "Closed";
  return status;
}

function renderRoomOptions(rooms) {
  const selectedCode = latestRoomState?.code || roomSelect.value;
  roomSelect.innerHTML = rooms
    .map(
      (room) =>
        `<option value="${room.code}" ${room.code === selectedCode ? "selected" : ""}>${room.code}</option>`
    )
    .join("");
}

function renderRoomSummaries(rooms) {
  latestRoomSummaries = rooms;
  renderRoomOptions(rooms);
  renderList(
    roomSummaries,
    rooms,
    (room) => `
      <div class="list-item">
        <span><strong>${room.code}</strong> - ${statusLabel(room.status)}</span>
        <span>${room.assignedCount}/${room.expectedCount} assigned</span>
      </div>
    `,
    "No room information yet."
  );
}

function stopKeepalive() {
  if (keepaliveTimerId) {
    window.clearInterval(keepaliveTimerId);
    keepaliveTimerId = null;
  }
}

function startKeepaliveIfNeeded() {
  stopKeepalive();

  if (!latestRoomState || latestRoomState.status !== "open") {
    return;
  }

  keepaliveTimerId = window.setInterval(() => {
    socket.emit("teacher:keepalive", { roomCode: latestRoomState.code }, () => {});
  }, KEEPALIVE_INTERVAL_MS);
}

function renderSelectedRoom(room) {
  latestRoomState = room;
  teacherRoomPanel.classList.remove("hidden");
  renderRoomOptions(latestRoomSummaries);
  startKeepaliveIfNeeded();

  roomCodeEl.textContent = room.code;
  roomStatusText.textContent = statusLabel(room.status);
  expectedCountEl.textContent = room.expectedCount;
  joinedCountEl.textContent = room.joinedCount;
  assignedCountEl.textContent = room.assignedCount;

  openRoomButton.disabled = room.status !== "waiting";
  closeRoomButton.disabled = room.status !== "open";
  resetRoomButton.disabled = room.status === "open";
  downloadCsvButton.classList.toggle("hidden", room.status !== "closed");

  renderList(
    teacherAssignments,
    room.assignments,
    (assignment) => `
      <div class="list-item list-item-vertical">
        <span><strong>${assignment.name || "No name provided"}</strong> (${assignment.studentId})</span>
        <span>Joined: ${formatTime(assignment.joinedAt)}</span>
        <span>Selected: ${formatTime(assignment.selectedAt)}</span>
        <span>Assigned: SDG ${assignment.assignedSdgId} - ${assignment.sdgTitle}</span>
        <span>Source: ${assignment.assignmentSource === "manual" ? "Student choice" : "Random at close"}</span>
      </div>
    `,
    "Assignments will appear here."
  );

  renderList(
    teacherPending,
    room.pendingParticipants,
    (participant) => `
      <div class="list-item list-item-vertical">
        <span><strong>${participant.name || "No name yet"}</strong> (${participant.studentId})</span>
        <span>Joined: ${formatTime(participant.joinedAt)}</span>
        <span>Status: ${participant.status}</span>
      </div>
    `,
    "No pending students."
  );
}

function downloadAssignmentsCsv() {
  if (!latestRoomState || latestRoomState.status !== "closed") {
    return;
  }

  const header = [
    "Student Name",
    "ID Number",
    "Joined At",
    "Selected At",
    "Assigned SDG Number",
    "Assigned SDG Title",
    "Assignment Source"
  ];

  const rows = latestRoomState.assignments.map((assignment) => [
    assignment.name,
    assignment.studentId,
    formatIndianDateTime(assignment.joinedAt),
    formatIndianDateTime(assignment.selectedAt),
    assignment.assignedSdgId,
    assignment.sdgTitle,
    assignment.assignmentSource
  ]);

  const csv = [header, ...rows]
    .map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `sdg-assignments-${latestRoomState.code}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

teacherLoginForm.addEventListener("submit", (event) => {
  event.preventDefault();

  socket.emit("teacher:login", { password: teacherPasswordInput.value.trim() }, (response) => {
    if (!response?.ok) {
      alert(response?.message || "Incorrect password.");
      return;
    }

    teacherLoginForm.classList.add("hidden");
    teacherConsole.classList.remove("hidden");
    renderRoomSummaries(response.rooms || []);
  });
});

viewRoomButton.addEventListener("click", () => {
  socket.emit("teacher:select-room", { roomCode: roomSelect.value }, (response) => {
    if (!response?.ok) {
      alert(response?.message || "Could not load room.");
      return;
    }
    renderSelectedRoom(response.room);
  });
});

openRoomButton.addEventListener("click", () => {
  socket.emit("teacher:open-room", { roomCode: roomSelect.value }, (response) => {
    if (!response?.ok) {
      alert(response?.message || "Could not open room.");
      return;
    }
    renderSelectedRoom(response.room);
  });
});

closeRoomButton.addEventListener("click", () => {
  socket.emit("teacher:close-room", { roomCode: roomSelect.value }, (response) => {
    if (!response?.ok) {
      alert(response?.message || "Could not close room.");
      return;
    }
    renderSelectedRoom(response.room);
  });
});

resetRoomButton.addEventListener("click", () => {
  socket.emit("teacher:reset-room", { roomCode: roomSelect.value }, (response) => {
    if (!response?.ok) {
      alert(response?.message || "Could not reset room.");
      return;
    }
    renderSelectedRoom(response.room);
  });
});

downloadCsvButton.addEventListener("click", downloadAssignmentsCsv);

socket.on("teacher:rooms", (rooms) => {
  renderRoomSummaries(rooms);
});

socket.on("room:update", (room) => {
  if (latestRoomState && room.code === latestRoomState.code) {
    renderSelectedRoom(room);
  }
});

window.addEventListener("beforeunload", stopKeepalive);
