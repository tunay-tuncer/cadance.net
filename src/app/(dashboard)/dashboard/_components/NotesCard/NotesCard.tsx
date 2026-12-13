"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./NotesCard.module.css";
import BaseCard from "@/components/ui/BaseCard/BaseCard";
import { useAuth } from "@/context/AuthContext";
import {
    HiOutlinePlus,
    HiOutlineTrash,
    HiOutlinePencilSquare,
    HiOutlineCheck,
    HiOutlineXMark,
    HiOutlineClipboardDocument,
} from "react-icons/hi2";
import {
    NoteItem,
    subscribeToUserNotes,
    addNoteToUser,
    updateUserNote,
    deleteUserNote,
} from "../../../../../lib/fireabase/noteService";

const NotesCard = () => {
    const { user } = useAuth();
    const [notes, setNotes] = useState<NoteItem[]>([]);
    const [newNote, setNewNote] = useState<string>("");
    const [isAdding, setIsAdding] = useState<boolean>(false);
    const [loading, setLoading] = useState<boolean>(true);

    // Edit State
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editingText, setEditingText] = useState<string>("");

    // Copy feedback state per note
    const [copyStatusById, setCopyStatusById] = useState<
        Record<string, { status: "copied" | "failed"; message: string }>
    >({});
    const copyTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
    const lastAnnouncementRef = useRef<string>("");

    useEffect(() => {
        const timers = copyTimersRef.current;
        return () => {
            timers.forEach((timer) => clearTimeout(timer));
            timers.clear();
        };
    }, []);

    useEffect(() => {
        if (!user?.uid) {
            setNotes([]);
            setLoading(false);
            return;
        }

        const unsubscribe = subscribeToUserNotes(user.uid, (fetchedNotes) => {
            setNotes(fetchedNotes);
            setLoading(false);
        });

        return () => unsubscribe();
    }, [user?.uid]);

    const handleAddNote = async () => {
        if (!newNote.trim() || !user?.uid) return;

        const colorIndex = notes.length % 3;
        const noteText = newNote.trim();

        setNewNote("");
        setIsAdding(false);

        try {
            await addNoteToUser(user.uid, noteText, colorIndex);
        } catch (error) {
            console.error("Not eklenirken hata oluştu:", error);
        }
    };

    const handleStartEdit = (item: NoteItem) => {
        setEditingId(item.id);
        setEditingText(item.note);
    };

    const handleCancelEdit = () => {
        setEditingId(null);
        setEditingText("");
    };

    const handleSaveEdit = async (id: string) => {
        if (!user?.uid || !editingText.trim()) return;

        try {
            await updateUserNote(user.uid, id, editingText);
            setEditingId(null);
            setEditingText("");
        } catch (error) {
            console.error("Not güncellenirken hata oluştu:", error);
        }
    };

    const handleDeleteNote = async (id: string) => {
        if (!user?.uid) return;

        try {
            await deleteUserNote(user.uid, id);
        } catch (error) {
            console.error("Not silinirken hata oluştu:", error);
        }
    };

    const legacyCopyText = (text: string): boolean => {
        const previousFocus = document.activeElement as HTMLElement | null;
        const field = document.createElement("textarea");
        field.value = text;
        field.setAttribute("readonly", "");
        field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
        document.body.append(field);
        field.select();
        try {
            return document.execCommand("copy");
        } finally {
            field.remove();
            previousFocus?.focus({ preventScroll: true });
        }
    };

    const handleCopyNote = async (item: NoteItem) => {
        const text = item.note;
        if (!text) return;

        let ok = false;
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                ok = true;
            } else {
                ok = legacyCopyText(text);
            }
        } catch {
            ok = legacyCopyText(text);
        }

        const existingTimer = copyTimersRef.current.get(item.id);
        if (existingTimer) {
            clearTimeout(existingTimer);
        }

        let message = ok ? "Kopyalandı" : "Kopyalanamadı";
        if (message === lastAnnouncementRef.current) {
            message += "\u00A0";
        }
        lastAnnouncementRef.current = message;

        setCopyStatusById((prev) => ({
            ...prev,
            [item.id]: { status: ok ? "copied" : "failed", message },
        }));

        const timer = setTimeout(() => {
            setCopyStatusById((prev) => {
                const next = { ...prev };
                delete next[item.id];
                return next;
            });
            copyTimersRef.current.delete(item.id);
        }, 2000);

        copyTimersRef.current.set(item.id, timer);
    };

    return (
        <BaseCard className={styles.noteCardContainer}>
            {/* HEADER */}
            <div className={styles.headerArea}>
                <div className={styles.titleWrapper}>
                    <h3 className={styles.sectionTitle}>Yapışkan Notlar</h3>
                    <span className={styles.noteCounter}>
                        {loading ? "..." : `${notes.length} not`}
                    </span>
                </div>
                <button
                    type="button"
                    className={styles.addNoteBtn}
                    onClick={() => setIsAdding((prev) => !prev)}
                    disabled={!user}
                >
                    <HiOutlinePlus className={styles.btnIcon} />
                    <span>Yeni Not</span>
                </button>
            </div>

            {/* QUICK ADD FORM */}
            {isAdding && (
                <div className={styles.addForm}>
                    <textarea
                        placeholder="Hızlı bir not, ölçü veya hatırlatma yazın..."
                        className={styles.noteTextarea}
                        value={newNote}
                        onChange={(e) => setNewNote(e.target.value)}
                        rows={3}
                        autoFocus
                    />
                    <div className={styles.formActions}>
                        <button
                            type="button"
                            className={styles.cancelBtn}
                            onClick={() => {
                                setIsAdding(false);
                                setNewNote("");
                            }}
                        >
                            İptal
                        </button>
                        <button
                            type="button"
                            className={styles.saveBtn}
                            onClick={handleAddNote}
                        >
                            Notu Sabitle
                        </button>
                    </div>
                </div>
            )}

            {/* STICKY NOTES GRID LIST */}
            <div className={styles.notesGrid}>
                {notes.length === 0 && !loading ? (
                    <div className={styles.emptyState}>
                        <p>Henüz yapışkan not yok. İlk notunuzu sabitleyin!</p>
                    </div>
                ) : (
                    notes.map((item) => (
                        <div
                            key={item.id}
                            className={`${styles.stickyNote} ${item.colorIndex === 1
                                ? styles.noteTeal
                                : item.colorIndex === 2
                                    ? styles.noteRose
                                    : styles.noteAmber
                                }`}
                        >
                            <div className={styles.notePin} />

                            {editingId === item.id ? (
                                /* INLINE EDIT VIEW */
                                <div className={styles.inlineEditArea}>
                                    <textarea
                                        className={styles.inlineEditTextarea}
                                        value={editingText}
                                        onChange={(e) => setEditingText(e.target.value)}
                                        rows={3}
                                        autoFocus
                                    />
                                    <div className={styles.inlineEditActions}>
                                        <button
                                            type="button"
                                            className={styles.iconActionBtn}
                                            onClick={handleCancelEdit}
                                            title="İptal"
                                        >
                                            <HiOutlineXMark />
                                        </button>
                                        <button
                                            type="button"
                                            className={`${styles.iconActionBtn} ${styles.confirmEditBtn}`}
                                            onClick={() => handleSaveEdit(item.id)}
                                            title="Kaydet"
                                        >
                                            <HiOutlineCheck />
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                /* NORMAL VIEW */
                                <>
                                    <p className={styles.noteBody}>{item.note}</p>

                                    <div className={styles.noteFooter}>
                                        <span className={styles.noteDate}>{item.createdAt}</span>
                                        <div
                                            className={`${styles.cardActions} ${copyStatusById[item.id] ? styles.cardActionsVisible : ""}`}
                                        >
                                            <span className={styles.copyWrapper}>
                                                <button
                                                    type="button"
                                                    className={`${styles.cardActionBtn} ${styles.copyBtn} ${copyStatusById[item.id]?.status === "copied" ? styles.copyBtnCopied : ""} ${copyStatusById[item.id]?.status === "failed" ? styles.copyBtnFailed : ""}`}
                                                    onClick={() => handleCopyNote(item)}
                                                    aria-label="Notu panoya kopyala"
                                                    title={
                                                        copyStatusById[item.id]?.status === "copied"
                                                            ? "Kopyalandı"
                                                            : copyStatusById[item.id]?.status === "failed"
                                                                ? "Kopyalanamadı"
                                                                : "Notu kopyala"
                                                    }
                                                    data-copied={copyStatusById[item.id]?.status === "copied" ? "" : undefined}
                                                    data-failed={copyStatusById[item.id]?.status === "failed" ? "" : undefined}
                                                >
                                                    {copyStatusById[item.id]?.status === "copied" ? (
                                                        <HiOutlineCheck aria-hidden="true" />
                                                    ) : (
                                                        <HiOutlineClipboardDocument aria-hidden="true" />
                                                    )}
                                                </button>
                                                <span
                                                    className={`${styles.copyTip} ${copyStatusById[item.id] ? styles.copyTipVisible : ""} ${copyStatusById[item.id]?.status === "failed" ? styles.copyTipFailed : ""}`}
                                                    role="status"
                                                >
                                                    {copyStatusById[item.id]?.message ?? ""}
                                                </span>
                                            </span>
                                            <button
                                                type="button"
                                                className={styles.cardActionBtn}
                                                onClick={() => handleStartEdit(item)}
                                                aria-label="Notu düzenle"
                                                title="Notu düzenle"
                                            >
                                                <HiOutlinePencilSquare aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                className={`${styles.cardActionBtn} ${styles.deleteBtn}`}
                                                onClick={() => handleDeleteNote(item.id)}
                                                aria-label="Notu sil"
                                                title="Notu sil"
                                            >
                                                <HiOutlineTrash aria-hidden="true" />
                                            </button>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    ))
                )}
            </div>
        </BaseCard>
    );
};

export default NotesCard;