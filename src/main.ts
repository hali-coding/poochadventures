import "./engine/babylonImports";
import { Game, type TestHook } from "./game";

declare global {
  interface Window {
    __game?: TestHook;
  }
}

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const ui = document.querySelector<HTMLElement>("#ui")!;

try {
  const game = new Game(canvas, ui);
  if (import.meta.env.DEV || new URLSearchParams(location.search).has("debug")) window.__game = game.testHook();
  game.start().catch((error: unknown) => {
    console.error(error);
    game.fail("The game could not load. Please check your connection and try again.");
  });
} catch (error) {
  console.error(error);
  ui.textContent = "This game needs 3D graphics (WebGL2). Please try an up-to-date browser.";
}
