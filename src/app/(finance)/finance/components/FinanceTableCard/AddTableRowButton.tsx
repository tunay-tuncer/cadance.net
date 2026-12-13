"use client"
import { MdAdd } from "react-icons/md"
import styles from "./FinanceTableCard.module.css"

interface AddTableRowButtonProps {
    onClick: () => void;
    isAddingRow: boolean;
}

const AddTableRowButton = ({ onClick, isAddingRow }: AddTableRowButtonProps) => {
    const handleAddTableRowClick = () => {
        if (!isAddingRow) {
            onClick();
        }
    }

    return (
        <button className={styles.addTableRowButton} title="Yeni satır ekle" onClick={handleAddTableRowClick}>
            <MdAdd className={styles.addTableRowIcon} />
            <span>{isAddingRow ? "Ekleniyor..." : "Yeni satır ekle"}</span>
        </button>
    )
}

export default AddTableRowButton