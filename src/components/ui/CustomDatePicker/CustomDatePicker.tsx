"use client";

import React, { useState, useRef, useEffect } from "react";
import {
    format,
    startOfMonth,
    endOfMonth,
    startOfWeek,
    endOfWeek,
    eachDayOfInterval,
    isSameMonth,
    isSameDay,
    isValid,
    addMonths,
    subMonths,
    parseISO,
} from "date-fns";
import { tr } from "date-fns/locale";
import { FaChevronLeft, FaChevronRight, FaChevronDown } from "react-icons/fa";
import { MdCalendarToday } from "react-icons/md";
import styles from "./CustomDatePicker.module.css";

export interface CustomDatePickerProps {
    value: string; // 'yyyy-MM-dd' (also gracefully parses 'dd.MM.yyyy' / 'dd/MM/yyyy')
    onChange: (date: string) => void;
    compact?: boolean;
    className?: string;
}

const parseDateValue = (val?: string): Date | null => {
    if (!val || !val.trim()) return null;
    const trimmed = val.trim();

    // Support Turkish DD.MM.YYYY or DD/MM/YYYY format
    const dmyMatch = trimmed.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
    if (dmyMatch) {
        const day = Number(dmyMatch[1]);
        const month = Number(dmyMatch[2]);
        const year = Number(dmyMatch[3]);
        const constructed = new Date(year, month - 1, day);
        if (
            isValid(constructed) &&
            constructed.getFullYear() === year &&
            constructed.getMonth() === month - 1 &&
            constructed.getDate() === day
        ) {
            return constructed;
        }
    }

    try {
        const isoParsed = parseISO(trimmed);
        if (isValid(isoParsed)) return isoParsed;
    } catch {
        // Ignore and try native fallback
    }

    const nativeParsed = new Date(trimmed);
    return isValid(nativeParsed) ? nativeParsed : null;
};

const CustomDatePicker: React.FC<CustomDatePickerProps> = ({
    value,
    onChange,
    compact = false,
    className = "",
}) => {
    const [isOpen, setIsOpen] = useState<boolean>(false);
    const containerRef = useRef<HTMLDivElement>(null);

    const [currentMonth, setCurrentMonth] = useState<Date>(
        () => parseDateValue(value) || new Date()
    );

    // Close on click outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener("mousedown", handleClickOutside);
            document.addEventListener("keydown", handleKeyDown);
        }
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [isOpen]);

    // Calendar grid calculations (safe even if currentMonth were ever invalid)
    const safeMonth = isValid(currentMonth) ? currentMonth : new Date();
    const monthStart = startOfMonth(safeMonth);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });
    const days = eachDayOfInterval({ start: startDate, end: endDate });

    const [openUpwards, setOpenUpwards] = useState<boolean>(false);

    const toggleOpen = () => {
        if (!isOpen) {
            setCurrentMonth(parseDateValue(value) || new Date());
            if (containerRef.current) {
                const rect = containerRef.current.getBoundingClientRect();
                const spaceBelow = window.innerHeight - rect.bottom;
                setOpenUpwards(spaceBelow < 290 && rect.top > 290);
            }
        }
        setIsOpen((prev) => !prev);
    };

    const nextMonth = (e: React.MouseEvent) => {
        e.stopPropagation();
        setCurrentMonth(addMonths(safeMonth, 1));
    };

    const prevMonth = (e: React.MouseEvent) => {
        e.stopPropagation();
        setCurrentMonth(subMonths(safeMonth, 1));
    };

    const goToToday = (e: React.MouseEvent) => {
        e.stopPropagation();
        const today = new Date();
        setCurrentMonth(today);
        onChange(format(today, "yyyy-MM-dd"));
        setIsOpen(false);
    };

    const handleDayClick = (day: Date) => {
        onChange(format(day, "yyyy-MM-dd"));
        setIsOpen(false);
    };

    const selectedDateObj = parseDateValue(value);

    const formattedDisplayDate = selectedDateObj
        ? format(selectedDateObj, compact ? "dd.MM.yy" : "dd MMM yyyy", { locale: tr })
        : value || "Tarih seç";

    return (
        <div className={`${styles.customDatePickerContainer} ${className}`} ref={containerRef}>
            {/* TRIGGER BUTTON */}
            <button
                type="button"
                className={`${styles.customDateTrigger} ${compact ? styles.compactTrigger : ""} ${
                    isOpen ? styles.customDateTriggerActive : ""
                }`}
                onClick={toggleOpen}
                aria-label="Tarih seç"
                aria-expanded={isOpen}
            >
                <div className={styles.dateTriggerLeft}>
                    <MdCalendarToday className={styles.calendarIcon} />
                    <span className={styles.dateTriggerText}>{formattedDisplayDate}</span>
                </div>
                <FaChevronDown
                    className={`${styles.chevronIcon} ${isOpen ? styles.chevronOpen : ""}`}
                />
            </button>

            {/* CUSTOM CALENDAR POPOVER */}
            {isOpen && (
                <div
                    className={`${styles.calendarDropdown} ${
                        openUpwards ? styles.dropdownUpwards : ""
                    }`}
                >
                    {/* Header: Month, Year, Today, Prev/Next buttons */}
                    <div className={styles.pickerHeader}>
                        <div className={styles.pickerTitleSection}>
                            <span className={styles.pickerMonthTitle}>
                                {format(safeMonth, "MMMM yyyy", { locale: tr })}
                            </span>
                            <button
                                type="button"
                                onClick={goToToday}
                                className={styles.pickerTodayBtn}
                            >
                                Bugün
                            </button>
                        </div>

                        <div className={styles.pickerNavButtons}>
                            <button
                                type="button"
                                onClick={prevMonth}
                                className={styles.pickerNavBtn}
                                aria-label="Önceki ay"
                            >
                                <FaChevronLeft size={10} />
                            </button>
                            <button
                                type="button"
                                onClick={nextMonth}
                                className={styles.pickerNavBtn}
                                aria-label="Sonraki ay"
                            >
                                <FaChevronRight size={10} />
                            </button>
                        </div>
                    </div>

                    {/* Weekdays row: Pzt Sal Çar Per Cum Cmt Paz */}
                    <div className={styles.pickerWeekdays}>
                        <span>Pzt</span>
                        <span>Sal</span>
                        <span>Çar</span>
                        <span>Per</span>
                        <span>Cum</span>
                        <span>Cmt</span>
                        <span>Paz</span>
                    </div>

                    {/* Days grid */}
                    <div className={styles.pickerDaysGrid}>
                        {days.map((day) => {
                            const isSelected = Boolean(selectedDateObj && isSameDay(day, selectedDateObj));
                            const isToday = isSameDay(day, new Date());
                            const isCurrentMonth = isSameMonth(day, safeMonth);

                            return (
                                <button
                                    key={day.toISOString()}
                                    type="button"
                                    onClick={() => handleDayClick(day)}
                                    className={`
                                        ${styles.pickerDayCell}
                                        ${!isCurrentMonth ? styles.pickerOtherMonthDay : ""}
                                        ${isSelected ? styles.pickerSelectedDay : ""}
                                        ${isToday && !isSelected ? styles.pickerTodayCell : ""}
                                    `}
                                >
                                    {format(day, "d")}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
};

export default CustomDatePicker;
