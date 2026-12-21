import type { DeskSpace } from "life-dashboard-task-rules";
import { NoteEditor } from "../drive/NoteEditor";
import { useDrive } from "../drive/useDrive";

/** One of a desk's reports, open in place of the desk page: a note, read or edited as any other. */
export function ReportView({ space, reportId, canEdit, onBack }: { space: DeskSpace; reportId: string; canEdit: boolean; onBack: () => void }) {
  const drive = useDrive(space);
  return <NoteEditor space={space} noteId={reportId} drive={drive} canEdit={canEdit} onBack={onBack} />;
}
