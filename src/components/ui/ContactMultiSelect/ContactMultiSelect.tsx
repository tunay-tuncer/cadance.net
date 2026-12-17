"use client";

import React from "react";
import { TbUser, TbBuilding, TbX } from "react-icons/tb";
import {
    ContactItem,
    CONTACT_TYPE_LABELS,
    getPrimaryPhone,
} from "@/types/contact";
import CustomSelect, { SelectOption } from "@/components/ui/CustomSelect/CustomSelect";
import styles from "./ContactMultiSelect.module.css";

interface ContactMultiSelectProps {
    contacts: ContactItem[];
    selectedIds: string[];
    onChange: (nextIds: string[]) => void;
    placeholder?: string;
    ariaLabel?: string;
}

export default function ContactMultiSelect({
    contacts,
    selectedIds,
    onChange,
    placeholder = "+ Kişi ekle...",
    ariaLabel = "Kişi seç",
}: ContactMultiSelectProps) {
    const selectedContacts = selectedIds
        .map((id) => contacts.find((c) => c.id === id))
        .filter((c): c is ContactItem => Boolean(c));

    const availableOptions: SelectOption[] = contacts
        .filter((c) => !selectedIds.includes(c.id))
        .map((c) => {
            const phone = getPrimaryPhone(c);
            return {
                value: c.id,
                label: c.name,
                subtext: `${CONTACT_TYPE_LABELS[c.type]}${phone ? ` • ${phone}` : ""}`,
            };
        });

    const handleAdd = (contactId: string) => {
        if (!contactId || selectedIds.includes(contactId)) return;
        onChange([...selectedIds, contactId]);
    };

    const handleRemove = (contactId: string) => {
        onChange(selectedIds.filter((id) => id !== contactId));
    };

    return (
        <div className={styles.wrapper}>
            {selectedContacts.length > 0 && (
                <div className={styles.chipsRow}>
                    {selectedContacts.map((c) => (
                        <span key={c.id} className={styles.chip}>
                            {c.type === "corporate" ? (
                                <TbBuilding size={12} className={styles.chipIcon} />
                            ) : (
                                <TbUser size={12} className={styles.chipIcon} />
                            )}
                            <span className={styles.chipLabel} title={c.name}>
                                {c.name}
                            </span>
                            <button
                                type="button"
                                onClick={() => handleRemove(c.id)}
                                className={styles.chipRemoveBtn}
                                title={`${c.name} bağlantısını kaldır`}
                                aria-label={`${c.name} kaldır`}
                            >
                                <TbX size={12} />
                            </button>
                        </span>
                    ))}
                </div>
            )}

            <CustomSelect
                options={availableOptions}
                value=""
                onChange={handleAdd}
                placeholder={
                    availableOptions.length === 0
                        ? selectedContacts.length > 0
                            ? "Tüm kayıtlı kişiler eklendi"
                            : "Henüz kayıtlı kişi yok"
                        : placeholder
                }
                disabled={availableOptions.length === 0}
                ariaLabel={ariaLabel}
            />
        </div>
    );
}
