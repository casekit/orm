import { FieldType, ModelDefinitions, ModelName } from "@casekit/orm-schema";

import { CreateOneParams } from "./CreateOneParams.js";

/**
 * Only a plain insert or an unconditional upsert always returns a row.
 * Anything that might be DO NOTHING or carry a `where` (even an optional
 * one, or an option typed as the whole OnConflictClause union) may not.
 */
type AlwaysReturnsRow<Q> = Q extends { onConflict: infer OnConflict }
    ? OnConflict extends undefined | { do: "update"; where?: undefined }
        ? true
        : false
    : true;

export type CreateOneResult<
    Models extends ModelDefinitions,
    M extends ModelName<Models>,
    Q extends CreateOneParams<Models, M>,
> =
    Q["returning"] extends NonNullable<Q["returning"]>
        ? AlwaysReturnsRow<Q> extends true
            ? { [C in Q["returning"][number]]: FieldType<Models[M], C> }
            : { [C in Q["returning"][number]]: FieldType<Models[M], C> } | null
        : number;
