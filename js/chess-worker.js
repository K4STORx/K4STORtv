importScripts('chess-engine.js');

onmessage = ({ data }) => {
  postMessage({ id: data.id, move: chooseMove(data.moves, data.level) });
};
