const { execFile } = require("node:child_process");

const GAME_EXE = "AI Startup Simulator.exe";
const POLL_MS = 4000;

function isGameRunning() {
  return new Promise((resolve) => {
    execFile("tasklist", ["/FI", `IMAGENAME eq ${GAME_EXE}`, "/FO", "CSV", "/NH"], { windowsHide: true }, (err, out) => {
      resolve(!err && out.toLowerCase().includes(GAME_EXE.toLowerCase()));
    });
  });
}

function watchGame(onChange) {
  let last = null;
  const checkGame = async () => {
    const running = await isGameRunning();
    if (running !== last) {
      const first = last === null;
      last = running;
      onChange(running, first);
    }
  };
  checkGame();
  return setInterval(checkGame, POLL_MS);
}

module.exports = { watchGame, isGameRunning };
