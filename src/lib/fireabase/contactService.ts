import {
    collection,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    getDocs,
    query,
    where,
    onSnapshot,
    serverTimestamp,
    writeBatch,
    QueryDocumentSnapshot,
} from "firebase/firestore";
import { db } from "./client";
import {
    ContactEmail,
    ContactInput,
    ContactItem,
    ContactPhone,
    getPrimaryPhone,
    normalizeContactEmails,
    normalizeContactPhones,
    resolveContactRole,
    resolveContactType,
} from "@/types/contact";

const CONTACTS_SUBCOLLECTION = "contacts";
const PROJECTS_SUBCOLLECTION = "projects";

const mapContactDoc = (id: string, raw: Record<string, unknown>): ContactItem => {
    const rawEmails = Array.isArray(raw.emails)
        ? (raw.emails as ContactEmail[])
        : typeof raw.email === "string" && raw.email.trim()
          ? [{ id: "email_1", address: raw.email.trim(), label: "", isPrimary: true, receiveAutoMails: true }]
          : [];

    const rawPhones = Array.isArray(raw.phones)
        ? (raw.phones as ContactPhone[])
        : typeof raw.phone === "string" && raw.phone.trim()
          ? [{ id: "phone_1", number: raw.phone.trim(), label: "", isPrimary: true }]
          : [];

    const normalizedPhones = normalizeContactPhones(rawPhones);
    const primaryPhone =
        normalizedPhones.find((p) => p.isPrimary)?.number ||
        normalizedPhones[0]?.number ||
        String(raw.phone || "");

    const type = resolveContactType(raw.type);

    return {
        id,
        type,
        role: resolveContactRole(raw.role),
        name: String(raw.name || "İsimsiz Kişi"),
        phone: primaryPhone,
        phones: normalizedPhones,
        emails: normalizeContactEmails(rawEmails),
        address: String(raw.address || ""),
        identityOrTaxNo: String(raw.identityOrTaxNo || ""),
        taxOffice: type === "corporate" ? String(raw.taxOffice || "") : "",
        authorizedPerson: type === "corporate" ? String(raw.authorizedPerson || "") : "",
        notes: String(raw.notes || ""),
        createdAt: raw.createdAt,
        updatedAt: raw.updatedAt,
    };
};

/**
 * Find all projects referencing contactId (both new contactIds array and legacy contactId string).
 */
const fetchLinkedProjectsForContact = async (
    userId: string,
    contactId: string
): Promise<QueryDocumentSnapshot[]> => {
    const projectsRef = collection(db, "users", userId, PROJECTS_SUBCOLLECTION);
    const [arraySnap, legacySnap] = await Promise.all([
        getDocs(query(projectsRef, where("contactIds", "array-contains", contactId))),
        getDocs(query(projectsRef, where("contactId", "==", contactId))),
    ]);

    const dedup = new Map<string, QueryDocumentSnapshot>();
    for (const d of arraySnap.docs) dedup.set(d.id, d);
    for (const d of legacySnap.docs) dedup.set(d.id, d);
    return Array.from(dedup.values());
};

/**
 * Real-time subscription to user's contacts (users/{uid}/contacts), sorted alphabetically in Turkish.
 */
export const subscribeToUserContacts = (
    userId: string,
    callback: (contacts: ContactItem[]) => void
) => {
    if (!userId) {
        callback([]);
        return () => {};
    }

    const contactsRef = collection(db, "users", userId, CONTACTS_SUBCOLLECTION);

    return onSnapshot(
        contactsRef,
        (snapshot) => {
            const list = snapshot.docs.map((docSnap) =>
                mapContactDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
            );
            list.sort((a, b) => a.name.localeCompare(b.name, "tr-TR", { sensitivity: "base" }));
            callback(list);
        },
        (error) => {
            console.error("Error subscribing to contacts:", error);
        }
    );
};

/**
 * Create a new contact under users/{uid}/contacts.
 */
export const addUserContact = async (
    userId: string,
    input: ContactInput
): Promise<string | null> => {
    if (!userId || !input.name.trim()) return null;

    const contactsRef = collection(db, "users", userId, CONTACTS_SUBCOLLECTION);
    const type = resolveContactType(input.type);
    const normalizedEmails = normalizeContactEmails(input.emails);
    const normalizedPhones = normalizeContactPhones(
        input.phones && input.phones.length > 0
            ? input.phones
            : input.phone?.trim()
              ? [{ id: "phone_1", number: input.phone.trim(), label: "", isPrimary: true }]
              : []
    );
    const primaryPhone =
        normalizedPhones.find((p) => p.isPrimary)?.number ||
        normalizedPhones[0]?.number ||
        "";

    const docRef = await addDoc(contactsRef, {
        type,
        role: resolveContactRole(input.role),
        name: input.name.trim(),
        phone: primaryPhone,
        phones: normalizedPhones,
        emails: normalizedEmails,
        address: (input.address || "").trim(),
        identityOrTaxNo: (input.identityOrTaxNo || "").trim(),
        taxOffice: type === "corporate" ? (input.taxOffice || "").trim() : "",
        authorizedPerson: type === "corporate" ? (input.authorizedPerson || "").trim() : "",
        notes: (input.notes || "").trim(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });

    return docRef.id;
};

/**
 * Update an existing contact and keep linked projects' cached contactNames/contactName in sync.
 */
export const updateUserContact = async (
    userId: string,
    contactId: string,
    updates: Partial<ContactInput>
): Promise<void> => {
    if (!userId || !contactId) return;

    const contactRef = doc(db, "users", userId, CONTACTS_SUBCOLLECTION, contactId);
    const cleanUpdates: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
    };

    const nextType = updates.type !== undefined ? resolveContactType(updates.type) : undefined;
    if (nextType !== undefined) {
        cleanUpdates.type = nextType;
        if (nextType === "individual") {
            cleanUpdates.taxOffice = "";
            cleanUpdates.authorizedPerson = "";
        }
    }
    if (updates.role !== undefined) cleanUpdates.role = resolveContactRole(updates.role);
    if (updates.name !== undefined) cleanUpdates.name = updates.name.trim();

    if (updates.phones !== undefined) {
        const normalizedPhones = normalizeContactPhones(updates.phones);
        cleanUpdates.phones = normalizedPhones;
        cleanUpdates.phone = getPrimaryPhone({
            id: contactId,
            type: nextType || "individual",
            role: "client",
            name: "",
            phone: "",
            phones: normalizedPhones,
            emails: [],
            address: "",
        });
    } else if (updates.phone !== undefined) {
        const trimmed = updates.phone.trim();
        cleanUpdates.phone = trimmed;
        cleanUpdates.phones = trimmed
            ? [{ id: "phone_1", number: trimmed, label: "", isPrimary: true }]
            : [];
    }

    if (updates.emails !== undefined) cleanUpdates.emails = normalizeContactEmails(updates.emails);
    if (updates.address !== undefined) cleanUpdates.address = updates.address.trim();
    if (updates.identityOrTaxNo !== undefined) {
        cleanUpdates.identityOrTaxNo = updates.identityOrTaxNo.trim();
    }
    if (updates.taxOffice !== undefined && nextType !== "individual") {
        cleanUpdates.taxOffice = updates.taxOffice.trim();
    }
    if (updates.authorizedPerson !== undefined && nextType !== "individual") {
        cleanUpdates.authorizedPerson = updates.authorizedPerson.trim();
    }
    if (updates.notes !== undefined) cleanUpdates.notes = updates.notes.trim();

    await updateDoc(contactRef, cleanUpdates);

    // Keep cached contactNames & contactName on linked projects up to date
    if (updates.name !== undefined && updates.name.trim()) {
        const nextName = updates.name.trim();
        try {
            const linkedDocs = await fetchLinkedProjectsForContact(userId, contactId);
            if (linkedDocs.length > 0) {
                const batch = writeBatch(db);
                linkedDocs.forEach((pDoc) => {
                    const pData = pDoc.data();
                    const ids: string[] = Array.isArray(pData.contactIds)
                        ? pData.contactIds.map(String)
                        : pData.contactId
                          ? [String(pData.contactId)]
                          : [];
                    const names: string[] = Array.isArray(pData.contactNames)
                        ? pData.contactNames.map(String)
                        : pData.contactName
                          ? [String(pData.contactName)]
                          : [];
                    const nextNames = ids.map((id, idx) =>
                        id === contactId ? nextName : names[idx] || ""
                    );
                    batch.update(pDoc.ref, {
                        contactIds: ids,
                        contactNames: nextNames,
                        contactId: ids[0] || "",
                        contactName: nextNames[0] || "",
                    });
                });
                await batch.commit();
            }
        } catch (err) {
            console.error("Failed syncing contactName on linked projects:", err);
        }
    }
};

/**
 * Delete a contact and safely detach it from all linked projects (never deletes projects).
 */
export const deleteUserContact = async (
    userId: string,
    contactId: string
): Promise<void> => {
    if (!userId || !contactId) return;

    const contactRef = doc(db, "users", userId, CONTACTS_SUBCOLLECTION, contactId);

    try {
        const linkedDocs = await fetchLinkedProjectsForContact(userId, contactId);
        if (linkedDocs.length > 0) {
            const batch = writeBatch(db);
            linkedDocs.forEach((pDoc) => {
                const pData = pDoc.data();
                const ids: string[] = Array.isArray(pData.contactIds)
                    ? pData.contactIds.map(String)
                    : pData.contactId
                      ? [String(pData.contactId)]
                      : [];
                const names: string[] = Array.isArray(pData.contactNames)
                    ? pData.contactNames.map(String)
                    : pData.contactName
                      ? [String(pData.contactName)]
                      : [];

                const nextIds: string[] = [];
                const nextNames: string[] = [];
                ids.forEach((id, idx) => {
                    if (id !== contactId) {
                        nextIds.push(id);
                        nextNames.push(names[idx] || "");
                    }
                });

                batch.update(pDoc.ref, {
                    contactIds: nextIds,
                    contactNames: nextNames,
                    contactId: nextIds[0] || "",
                    contactName: nextNames[0] || "",
                });
            });
            await batch.commit();
        }
    } catch (err) {
        console.error("Failed detaching deleted contact from projects:", err);
    }

    await deleteDoc(contactRef);
};
