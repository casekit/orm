import { handler } from "./db-drop/handler.js";
import { builder } from "./db-drop/options.js";

export const dbDrop = {
    command: "drop",
    desc: "Drop the tables your models use (other tables and schemas are kept)",
    builder,
    handler,
};
