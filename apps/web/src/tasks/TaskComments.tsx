import { useState, type FormEvent, type KeyboardEvent } from "react";
import type { TaskUpdate } from "life-dashboard-shared-types";
import { asksManager, timeAgo } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";
import { Heading } from "../layout/Heading";
import { ManagerActions } from "../manager/ManagerActions";
import { ConfirmButton } from "../projects/ConfirmButton";

interface TaskCommentsProps {
  taskId: string;
  sharedProjectId?: string;
  comments: TaskUpdate[];
  currentUserId: string | null;
  /** Who wrote one: "You", a member's name, or "Someone". */
  authorOf: (actorUserId: string) => string;
  /** Re-reads the task's log after a change. */
  onChanged: () => void;
  /** On a shared task, a hint that @name tells someone. */
  canMention: boolean;
  /** Someone just asked @manager: keep re-reading until it answers. */
  onAskedManager: () => void;
}

/**
 * A task's comments (COLLABORATION.md, Task comments): anyone who sees the
 * task adds one, view-only people too; the writer edits or deletes theirs.
 * @manager asks the manager, which answers in the thread; what it suggests
 * waits there for the asker's Do it. Ctrl or Cmd + Enter sends.
 */
export function TaskComments({ taskId, sharedProjectId, comments, currentUserId, authorOf, onChanged, canMention, onAskedManager }: TaskCommentsProps) {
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
    if (!(await attempt(() => api.addTaskComment(taskId, draft, sharedProjectId), "Couldn't add the comment"))) return;
    if (asksManager(draft)) onAskedManager();
    setDraft("");
  }

  async function saveEdit() {
    if (!editing?.text.trim()) return;
    if (await attempt(() => api.editTaskComment(taskId, editing.id, editing.text, sharedProjectId), "Couldn't save the comment")) setEditing(null);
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
            {comment.report && (
              <ManagerActions
                actions={comment.report.actions}
                decides={comment.report.askedBy === currentUserId}
                askerName={authorOf(comment.report.askedBy)}
                onDecide={(choice, doIt) => void attempt(() => api.decideTaskComment(taskId, comment.id, choice, doIt, sharedProjectId), "Couldn't do that")}
                onUndo={(index) => void attempt(() => api.undoTaskCommentAction(taskId, comment.id, index, sharedProjectId), "Couldn't undo that")}
              />
            )}
            {comment.actorUserId === currentUserId && editing?.id !== comment.id && (
              <span className="comment-actions">
                <button type="button" className="quiet" onClick={() => setEditing({ id: comment.id, text: comment.text })}>
                  Edit
                </button>
                <ConfirmButton className="quiet" confirmLabel="Delete it" onConfirm={() => void attempt(() => api.deleteTaskComment(taskId, comment.id, sharedProjectId), "Couldn't delete the comment")}>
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
          placeholder={canMention ? "Add a comment · @name tells them, @manager asks the manager" : "Add a comment · @manager asks the manager"}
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
