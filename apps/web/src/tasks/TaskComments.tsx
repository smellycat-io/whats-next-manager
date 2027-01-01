import { useState, type FormEvent, type KeyboardEvent } from "react";
import type { ManagerChoice, TaskUpdate } from "life-dashboard-shared-types";
import { asksManager, timeAgo } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";
import { Heading } from "../layout/Heading";
import { ManagerActions } from "../manager/ManagerActions";
import { ConfirmButton } from "../projects/ConfirmButton";

/** Where the comments are saved: a task's, or those of the task an epic was turned from. Only a task's ask the manager. */
export interface CommentCalls {
  add: (text: string) => Promise<unknown>;
  edit: (commentId: string, text: string) => Promise<unknown>;
  remove: (commentId: string) => Promise<unknown>;
  manager?: {
    decide: (commentId: string, choice: ManagerChoice, doIt: boolean) => Promise<unknown>;
    undo: (commentId: string, index: number) => Promise<unknown>;
  };
}

/** A task's own comments, which can ask @manager. */
export function taskCommentCalls(taskId: string, sharedProjectId?: string): CommentCalls {
  return {
    add: (text) => api.addTaskComment(taskId, text, sharedProjectId),
    edit: (commentId, text) => api.editTaskComment(taskId, commentId, text, sharedProjectId),
    remove: (commentId) => api.deleteTaskComment(taskId, commentId, sharedProjectId),
    manager: {
      decide: (commentId, choice, doIt) => api.decideTaskComment(taskId, commentId, choice, doIt, sharedProjectId),
      undo: (commentId, index) => api.undoTaskCommentAction(taskId, commentId, index, sharedProjectId),
    },
  };
}

interface TaskCommentsProps {
  calls: CommentCalls;
  comments: TaskUpdate[];
  currentUserId: string | null;
  /** Who wrote one: "You", a member's name, or "Someone". */
  authorOf: (actorUserId: string) => string;
  /** Re-reads the task's log after a change. */
  onChanged: () => void;
  /** On a shared task, a hint that @name tells someone. */
  canMention: boolean;
  /** Someone just asked @manager: keep re-reading until it answers. */
  onAskedManager?: () => void;
}

/**
 * A task's comments (COLLABORATION.md, Task comments): anyone who sees the
 * task adds one, view-only people too; the writer edits or deletes theirs.
 * @manager asks the manager, which answers in the thread; what it suggests
 * waits there for the asker's Do it. Ctrl or Cmd + Enter sends.
 */
export function TaskComments({ calls, comments, currentUserId, authorOf, onChanged, canMention, onAskedManager }: TaskCommentsProps) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function attempt(change: () => Promise<unknown>, failure: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await change();
      onChanged();
      return true;
    } catch (changeError) {
      setError(`${failure}: ${messageOf(changeError)}`);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(event?: FormEvent) {
    event?.preventDefault();
    if (!draft.trim()) return;
    if (!(await attempt(() => calls.add(draft), "Couldn't add the comment"))) return;
    if (calls.manager && asksManager(draft)) onAskedManager?.();
    setDraft("");
  }

  async function saveEdit() {
    if (!editing?.text.trim()) return;
    if (await attempt(() => calls.edit(editing.id, editing.text), "Couldn't save the comment")) setEditing(null);
  }

  const sendsOnShortcut = (send: () => void) => (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      send();
    }
  };

  return (
    <section className="task-comments" aria-label="Comments">
      <Heading level={3}>Comments</Heading>
      {comments.length === 0 && <p className="empty">No comments yet.</p>}
      <ol className="comment-list">
        {comments.map((comment) => (
          <li key={comment.id} className="comment">
            <span className="update-when">
              <strong>{authorOf(comment.actorUserId)}</strong> · {timeAgo(comment.createdAt)}
              {comment.editedAt && " · edited"}
            </span>
            {editing?.id === comment.id ? (
              <div className="comment-edit">
                <textarea
                  aria-label="Edit comment"
                  value={editing.text}
                  rows={3}
                  onChange={(event) => setEditing({ id: comment.id, text: event.target.value })}
                  onKeyDown={sendsOnShortcut(() => void saveEdit())}
                />
                <span className="comment-actions">
                  <button type="button" disabled={busy || !editing.text.trim()} onClick={() => void saveEdit()}>
                    Save
                  </button>
                  <button type="button" className="quiet" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </span>
              </div>
            ) : (
              <p>{comment.text}</p>
            )}
            {comment.report && calls.manager && (
              <ManagerActions
                actions={comment.report.actions}
                decides={comment.report.askedBy === currentUserId}
                askerName={authorOf(comment.report.askedBy)}
                onDecide={(choice, doIt) => void attempt(() => calls.manager!.decide(comment.id, choice, doIt), "Couldn't do that")}
                onUndo={(index) => void attempt(() => calls.manager!.undo(comment.id, index), "Couldn't undo that")}
              />
            )}
            {comment.actorUserId === currentUserId && editing?.id !== comment.id && (
              <span className="comment-actions">
                <button type="button" className="quiet" onClick={() => setEditing({ id: comment.id, text: comment.text })}>
                  Edit
                </button>
                <ConfirmButton className="quiet" confirmLabel="Delete it" onConfirm={() => void attempt(() => calls.remove(comment.id), "Couldn't delete the comment")}>
                  Delete
                </ConfirmButton>
              </span>
            )}
          </li>
        ))}
      </ol>
      <form className="comment-new" onSubmit={(event) => void add(event)}>
        <textarea
          aria-label="Add a comment"
          placeholder={["Add a comment", canMention && "@name tells them", calls.manager && "@manager asks the manager"].filter(Boolean).join(" · ")}
          value={draft}
          rows={2}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={sendsOnShortcut(() => void add())}
        />
        <button type="submit" className="outline-button small" disabled={busy || !draft.trim()}>
          Comment
        </button>
      </form>
      {error && <p className="status error">{error}</p>}
    </section>
  );
}
