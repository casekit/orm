export interface NormalizedExtensionDefinition {
    readonly name: string;
    /** The schema to create the extension in, or null to let PostgreSQL choose. */
    readonly schema: string | null;
}
