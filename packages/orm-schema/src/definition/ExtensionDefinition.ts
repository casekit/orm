/**
 * A PostgreSQL extension to create. A plain string is the extension's name.
 *
 * An extension is installed in exactly one schema for the whole database,
 * so migrations look it up by name only: `schema` is only used when the
 * extension has to be created. Leave it out to let PostgreSQL choose (the
 * schema in the extension's control file, otherwise the first schema on the
 * `search_path`, normally `public`).
 */
export type ExtensionDefinition =
    | string
    | {
          readonly name: string;
          readonly schema?: string;
      };
