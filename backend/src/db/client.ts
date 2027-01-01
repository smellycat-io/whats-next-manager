import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  TransactionCanceledException,
} from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
  DeleteCommand,
  QueryCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";

/**
 * Single-table DynamoDB access layer (see DATA-MODEL.md). Every route
 * module reuses these generic helpers rather than calling the DynamoDB
 * SDK directly — one data-access layer, per CLAUDE.md's DRY/single-
 * responsibility rules.
 *
 * Table key names (`pk`/`sk`) and the GSI1 index name/shape mirror
 * infra/lib/constructs/database-construct.ts exactly.
 */

const TABLE_NAME = process.env.TABLE_NAME as string;
const GSI1_INDEX_NAME = "GSI1-sharedWorkspace";

// Guards updates and deletes. DynamoDB's UpdateItem otherwise creates the
// item when the key doesn't exist, which would leave a half-formed record
// with no `type`.
const ITEM_EXISTS = "attribute_exists(pk)";

const ddbClient = new DynamoDBClient({});
export const docClient = DynamoDBDocumentClient.from(ddbClient, {
  marshallOptions: { removeUndefinedValues: true },
});

export type TableItem = Record<string, unknown> & { pk: string; sk: string };

/** The `USER#<id>` PK convention used throughout DATA-MODEL.md. */
export function userPk(userId: string): string {
  return `USER#${userId}`;
}

/** A shared Project's own partition (see COLLABORATION.md). */
export function projectPk(projectId: string): string {
  return `PROJECT#${projectId}`;
}

export function workspacePk(workspaceId: string): string {
  return `WORKSPACE#${workspaceId}`;
}

export async function getItem(
  pk: string,
  sk: string,
): Promise<TableItem | undefined> {
  const result = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { pk, sk },
    }),
  );
  return result.Item as TableItem | undefined;
}

export async function putItem(item: TableItem): Promise<void> {
  await docClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: item,
    }),
  );
}

/** Saves an item only if none has its key yet. False when one already does. */
export async function createItem(item: TableItem): Promise<boolean> {
  const created = await ifConditionHolds(async () => {
    await docClient.send(new PutCommand({ TableName: TABLE_NAME, Item: item, ConditionExpression: "attribute_not_exists(pk)" }));
    return true;
  });
  return created ?? false;
}

/**
 * Applies `updates` to an existing item and returns the updated item, or
 * undefined when no item has that key or an `onlyIf` attribute doesn't
 * hold the given value. Never creates an item. A `null` value removes the
 * attribute.
 */
export async function updateItem(
  pk: string,
  sk: string,
  updates: Record<string, unknown>,
  onlyIf: Record<string, unknown> = {},
): Promise<TableItem | undefined> {
  if (Object.keys(updates).length === 0) {
    return getItem(pk, sk);
  }
  return ifConditionHolds(async () => {
    const result = await docClient.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { pk, sk },
        ...updateExpressionOf(updates, onlyIf),
        ReturnValues: "ALL_NEW",
      }),
    );
    return result.Attributes as TableItem;
  });
}

/** An update's expression: `updates` set (a null removed), on an item that exists and where each `onlyIf` holds. */
function updateExpressionOf(updates: Record<string, unknown>, onlyIf: Record<string, unknown>) {
  const expressionAttributeNames: Record<string, string> = {};
  const expressionAttributeValues: Record<string, unknown> = {};
  const setClauses: string[] = [];
  const removeClauses: string[] = [];

  Object.keys(updates).forEach((key, index) => {
    const nameToken = `#f${index}`;
    expressionAttributeNames[nameToken] = key;

    // null means "clear this attribute" — a plain SET to null would leave
    // a NULL-type value in place, which (unlike a genuinely absent
    // attribute) breaks sparse GSIs like GSI1 (see DATA-MODEL.md), so an
    // explicit REMOVE is needed instead.
    if (updates[key] === null) {
      removeClauses.push(nameToken);
    } else {
      const valueToken = `:v${index}`;
      expressionAttributeValues[valueToken] = updates[key];
      setClauses.push(`${nameToken} = ${valueToken}`);
    }
  });

  const conditionClauses = [ITEM_EXISTS];
  Object.entries(onlyIf).forEach(([key, value], index) => {
    expressionAttributeNames[`#c${index}`] = key;
    expressionAttributeValues[`:c${index}`] = value;
    conditionClauses.push(`#c${index} = :c${index}`);
  });

  return {
    UpdateExpression: [setClauses.length > 0 ? `SET ${setClauses.join(", ")}` : null, removeClauses.length > 0 ? `REMOVE ${removeClauses.join(", ")}` : null].filter(Boolean).join(" "),
    ConditionExpression: conditionClauses.join(" AND "),
    ExpressionAttributeNames: expressionAttributeNames,
    ExpressionAttributeValues: Object.keys(expressionAttributeValues).length > 0 ? expressionAttributeValues : undefined,
  };
}

/** Deletes an item. Returns false when no item has that key. */
export async function deleteItem(pk: string, sk: string): Promise<boolean> {
  const deleted = await ifConditionHolds(async () => {
    await docClient.send(
      new DeleteCommand({
        TableName: TABLE_NAME,
        Key: { pk, sk },
        ConditionExpression: ITEM_EXISTS,
      }),
    );
    return true;
  });
  return deleted ?? false;
}

/** One of several writes made together (`writeTogether`). */
export type TableWrite =
  | { put: TableItem; ifNew?: boolean }
  | { update: { pk: string; sk: string; updates: Record<string, unknown>; onlyIf?: Record<string, unknown> } }
  | { delete: { pk: string; sk: string } };

/** The most writes DynamoDB makes together. */
export const MAX_WRITES_TOGETHER = 100;

/**
 * Makes every write or none. False, with nothing changed, when a condition
 * fails: an update's or delete's item is gone, an `onlyIf` doesn't hold,
 * or an `ifNew` put's key is taken.
 */
export async function writeTogether(writes: TableWrite[]): Promise<boolean> {
  if (writes.length > MAX_WRITES_TOGETHER) throw new Error(`At most ${MAX_WRITES_TOGETHER} writes go together`);
  const transactItems = writes.map((write) => {
    if ("put" in write) return { Put: { TableName: TABLE_NAME, Item: write.put, ConditionExpression: write.ifNew ? "attribute_not_exists(pk)" : undefined } };
    if ("update" in write) {
      const { pk, sk, updates, onlyIf = {} } = write.update;
      return { Update: { TableName: TABLE_NAME, Key: { pk, sk }, ...updateExpressionOf(updates, onlyIf) } };
    }
    return { Delete: { TableName: TABLE_NAME, Key: write.delete, ConditionExpression: ITEM_EXISTS } };
  });
  try {
    await docClient.send(new TransactWriteCommand({ TransactItems: transactItems }));
    return true;
  } catch (error) {
    if (error instanceof TransactionCanceledException && error.CancellationReasons?.some((reason) => reason.Code === "ConditionalCheckFailed")) return false;
    throw error;
  }
}

/** Runs a conditional write, mapping a failed condition to undefined. */
async function ifConditionHolds<T>(write: () => Promise<T>): Promise<T | undefined> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return undefined;
    throw error;
  }
}

export async function queryByPk(
  pk: string,
  skPrefix?: string,
): Promise<TableItem[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: skPrefix
        ? "pk = :pk AND begins_with(sk, :skPrefix)"
        : "pk = :pk",
      ExpressionAttributeValues: skPrefix
        ? { ":pk": pk, ":skPrefix": skPrefix }
        : { ":pk": pk },
    }),
  );
  return (result.Items ?? []) as TableItem[];
}

/** A page of items under a sort-key prefix: strictly after and before the given sort keys, oldest or newest first. */
export interface PageQuery {
  after?: string;
  before?: string;
  limit: number;
  newestFirst?: boolean;
}

export async function queryPage(pk: string, skPrefix: string, { after, before, limit, newestFirst = false }: PageQuery): Promise<TableItem[]> {
  // BETWEEN is inclusive, so ask for the two bounds as well and drop them.
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "pk = :pk AND sk BETWEEN :low AND :high",
      ExpressionAttributeValues: { ":pk": pk, ":low": after ?? skPrefix, ":high": before ?? `${skPrefix}\uffff` },
      ScanIndexForward: !newestFirst,
      Limit: limit + 2,
    }),
  );
  return ((result.Items ?? []) as TableItem[]).filter((item) => item.sk !== after && item.sk !== before).slice(0, limit);
}

export async function queryByGsi1(
  sharedWorkspaceId: string,
): Promise<TableItem[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: GSI1_INDEX_NAME,
      KeyConditionExpression: "sharedWorkspaceId = :sharedWorkspaceId",
      ExpressionAttributeValues: { ":sharedWorkspaceId": sharedWorkspaceId },
    }),
  );
  return (result.Items ?? []) as TableItem[];
}
