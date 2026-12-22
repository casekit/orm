import type {
    ColumnSnapshot,
    ForeignKeySnapshot,
    GeneratedColumnSnapshot,
    TableSnapshot,
    UniqueConstraintSnapshot,
} from "../types.js";

export interface ColumnChanges {
    type?: { from: string; to: string };
    nullable?: { from: boolean; to: boolean };
    default?: { from: string | null; to: string | null };
    /**
     * Only ever a stored generated column becoming a plain one, which
     * Postgres can do in place (DROP EXPRESSION). Any other change to a
     * column's generation is a recreateColumn.
     */
    generated?: {
        from: GeneratedColumnSnapshot | null;
        to: GeneratedColumnSnapshot | null;
    };
}

export type SchemaDiffOperation =
    | { type: "createSchema"; schema: string }
    | { type: "dropSchema"; schema: string }
    | { type: "createExtension"; name: string; schema: string }
    | { type: "dropExtension"; name: string; schema: string }
    | { type: "createTable"; table: TableSnapshot }
    | { type: "dropTable"; schema: string; table: string }
    | {
          type: "addColumn";
          schema: string;
          table: string;
          column: ColumnSnapshot;
      }
    | {
          type: "dropColumn";
          schema: string;
          table: string;
          column: string;
          /** Set if the dropped column is generated. */
          generated?: true;
      }
    | {
          type: "renameColumn";
          schema: string;
          table: string;
          oldName: string;
          newName: string;
      }
    | {
          /**
           * Drop the column and add it again as `column`. Used when a
           * column's generation expression changes, or it becomes
           * generated, neither of which Postgres can do in place on every
           * supported version.
           */
          type: "recreateColumn";
          schema: string;
          table: string;
          column: ColumnSnapshot;
      }
    | {
          type: "alterColumn";
          schema: string;
          table: string;
          column: string;
          changes: ColumnChanges;
      }
    | {
          type: "addForeignKey";
          schema: string;
          table: string;
          foreignKey: ForeignKeySnapshot;
      }
    | {
          type: "dropForeignKey";
          schema: string;
          table: string;
          constraintName: string;
      }
    | {
          type: "addUniqueConstraint";
          schema: string;
          table: string;
          constraint: UniqueConstraintSnapshot;
      }
    | {
          type: "dropUniqueConstraint";
          schema: string;
          table: string;
          constraintName: string;
      }
    | {
          type: "renameForeignKey";
          schema: string;
          table: string;
          oldName: string;
          newName: string;
      }
    | {
          type: "renameUniqueConstraint";
          schema: string;
          table: string;
          oldName: string;
          newName: string;
      }
    | {
          type: "alterPrimaryKey";
          schema: string;
          table: string;
          oldConstraintName: string | null;
          oldColumns: string[];
          newColumns: string[];
      };
