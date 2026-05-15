const socket = io();

const joinForm = document.getElementById("join-form");
const roomCodeInput = document.getElementById("room-code-input");
const nameInput = document.getElementById("name-input");
const studentIdInput = document.getElementById("student-id-input");
const studentApp = document.getElementById("student-app");
const studentRoomLine = document.getElementById("student-room-line");
const studentStatus = document.getElementById("student-status");
const sdgSection = document.getElementById("sdg-section");
const sdgGrid = document.getElementById("sdg-grid");
const studentAssignments = document.getElementById("student-assignments");

let currentRoomCode = null;
let currentStudentId = null;
let myAssignedSdgId = null;

function renderAssignments(assignments) {
  if (!assignments.length) {
    studentAssignments.className = "list empty-box";
    studentAssignments.textContent = "No assignments yet.";
    return;
  }

  studentAssignments.className = "list";
  studentAssignments.innerHTML = assignments
    .map(
      (assignment) => `
        <div class="list-item">
          <span>${assignment.name || "No name provided"} (${assignment.studentId})</span>
          <span>SDG ${assignment.assignedSdgId}: ${assignment.sdgTitle}</span>
        </div>
      `
    )
    .join("");
}

function renderSdgs(room) {
  sdgGrid.innerHTML = room.sdgs
    .map((sdg) => {
      const isTaken = Boolean(sdg.takenBy);
      const isMine = myAssignedSdgId === sdg.id;
      const disabled = room.status !== "open" || isTaken || Boolean(myAssignedSdgId);
      const className = isMine ? "mine" : isTaken ? "taken" : "";
      const subtitle = isMine
        ? "You got this one"
        : isTaken
          ? `Taken by ${sdg.takenBy.name || sdg.takenBy.studentId}`
          : "Available";

      return `
        <button class="${className}" data-sdg-id="${sdg.id}" ${disabled ? "disabled" : ""}>
          <strong>SDG ${sdg.id}</strong>
          <div>${sdg.title}</div>
          <small>${subtitle}</small>
        </button>
      `;
    })
    .join("");

  Array.from(sdgGrid.querySelectorAll("button[data-sdg-id]")).forEach((button) => {
    button.addEventListener("click", () => {
      socket.emit(
        "student:pick",
        { roomCode: currentRoomCode, sdgId: Number(button.dataset.sdgId) },
        (response) => {
          if (!response?.ok) {
            alert(response?.message || "Could not select this SDG.");
          }
        }
      );
    });
  });
}

function renderRoom(room) {
  const me = room.participants.find((participant) => participant.studentId === currentStudentId);
  myAssignedSdgId = me?.assignedSdgId || null;

  studentRoomLine.textContent = `Room: ${room.code}`;
  renderAssignments(room.assignments);

  if (room.status === "waiting") {
    studentStatus.textContent = "You are in the waiting room. The teacher has not opened selection yet.";
    sdgSection.classList.add("hidden");
  } else if (room.status === "open") {
    if (me?.assignmentSource === "late-random" && myAssignedSdgId) {
      studentStatus.textContent = `You are too late. All the SDGs are taken, so your randomly assigned SDG is ${myAssignedSdgId}.`;
    } else {
      studentStatus.textContent = myAssignedSdgId
        ? `You already got SDG ${myAssignedSdgId}.`
        : "The room is open. Pick an SDG now.";
    }
    sdgSection.classList.remove("hidden");
  } else if (room.status === "closed") {
    studentStatus.textContent = myAssignedSdgId
      ? `The room is closed. Your final SDG is ${myAssignedSdgId}.`
      : "The room is closed.";
    sdgSection.classList.remove("hidden");
  }

  renderSdgs(room);
}

joinForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const roomCode = roomCodeInput.value.trim().toUpperCase();
  const name = nameInput.value.trim();
  const studentId = studentIdInput.value.trim();

  socket.emit("student:join", { roomCode, name, studentId }, (response) => {
    if (!response?.ok) {
      alert(response?.message || "Could not join room.");
      return;
    }

    currentRoomCode = roomCode;
    currentStudentId = response.studentId;
    joinForm.classList.add("hidden");
    studentApp.classList.remove("hidden");
    renderRoom(response.room);
  });
});

socket.on("room:update", (room) => {
  if (room.code === currentRoomCode) {
    renderRoom(room);
  }
});
