// The animated space backdrop (SVG globe at 30 fps) is checked visually in the browser, not in unit tests.
jest.mock("./src/components/SpaceScene", () => ({ SpaceScene: () => null }));
