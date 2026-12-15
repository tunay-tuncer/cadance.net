"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FaCheck, FaChevronDown } from "react-icons/fa";
import type { StatusOptionMeta } from "@/constants/workflowStatus";
import styles from "./StatusDropdown.module.css";

interface StatusDropdownProps<T extends string> {
    options: StatusOptionMeta<T>[];
    value: T;
    onChange: (value: T) => void;
    variant?: "pill" | "pill-md" | "field";
    useShortLabel?: boolean;
    prefix?: string;
    ariaLabel?: string;
    disabled?: boolean;
    menuMinWidth?: number;
    className?: string;
}

interface MenuCoords {
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    openUpwards: boolean;
}

export default function StatusDropdown<T extends string>({
    options,
    value,
    onChange,
    variant = "pill",
    useShortLabel = false,
    prefix,
    ariaLabel,
    disabled = false,
    menuMinWidth = 178,
    className = "",
}: StatusDropdownProps<T>) {
    const [isOpen, setIsOpen] = useState(false);
    const [coords, setCoords] = useState<MenuCoords | null>(null);

    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    const selected = options.find((opt) => opt.value === value) || options[0];

    const updatePosition = useCallback(() => {
        if (!triggerRef.current) return;
        const rect = triggerRef.current.getBoundingClientRect();
        const vh = window.innerHeight;
        const vw = window.innerWidth;
        const gap = 6;
        const margin = 10;

        const spaceBelow = vh - rect.bottom - gap - margin;
        const spaceAbove = rect.top - gap - margin;
        const openUpwards = spaceBelow < 190 && spaceAbove > spaceBelow;
        const maxHeight = Math.max(130, Math.min(270, openUpwards ? spaceAbove : spaceBelow));
        const width = Math.max(rect.width, menuMinWidth);
        const left = Math.max(margin, Math.min(rect.left, vw - width - margin));

        setCoords({
            top: openUpwards ? rect.top - gap : rect.bottom + gap,
            left,
            width,
            maxHeight,
            openUpwards,
        });
    }, [menuMinWidth]);

    useLayoutEffect(() => {
        if (!isOpen) return;
        updatePosition();
    }, [isOpen, updatePosition]);

    useEffect(() => {
        if (!isOpen) return;

        const handleOutside = (e: MouseEvent) => {
            const target = e.target as Node;
            if (containerRef.current?.contains(target) || menuRef.current?.contains(target)) {
                return;
            }
            setIsOpen(false);
        };

        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === "Escape") setIsOpen(false);
        };

        const handleScroll = (e: Event) => {
            if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
                return;
            }
            updatePosition();
        };

        document.addEventListener("mousedown", handleOutside);
        document.addEventListener("keydown", handleEsc);
        window.addEventListener("resize", updatePosition);
        window.addEventListener("scroll", handleScroll, true);

        return () => {
            document.removeEventListener("mousedown", handleOutside);
            document.removeEventListener("keydown", handleEsc);
            window.removeEventListener("resize", updatePosition);
            window.removeEventListener("scroll", handleScroll, true);
        };
    }, [isOpen, updatePosition]);

    const handleTriggerClick = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (disabled) return;
        setIsOpen((prev) => !prev);
    };

    const handleSelect = (e: React.MouseEvent, nextVal: T) => {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        if (nextVal !== value) {
            onChange(nextVal);
        }
    };

    const isField = variant === "field";
    const triggerVariantClass = isField
        ? `${styles.triggerField} ${isOpen ? styles.triggerFieldActive : ""}`
        : variant === "pill-md"
          ? styles.triggerPillMd
          : styles.triggerPill;

    const pillInlineStyle =
        !isField && selected
            ? {
                  color: selected.color,
                  backgroundColor: selected.bg,
                  borderColor: selected.border,
              }
            : undefined;

    const displayLabel = selected
        ? useShortLabel
            ? selected.shortLabel
            : selected.label
        : "";

    return (
        <div
            ref={containerRef}
            className={`${styles.container} ${isField ? styles.containerFull : ""} ${className}`}
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
            }}
        >
            <button
                ref={triggerRef}
                type="button"
                className={`${styles.trigger} ${triggerVariantClass}`}
                style={pillInlineStyle}
                onClick={handleTriggerClick}
                disabled={disabled}
                aria-label={ariaLabel}
                aria-expanded={isOpen}
                aria-haspopup="listbox"
            >
                <span className={styles.triggerLeft}>
                    {selected && (
                        <span
                            className={styles.dot}
                            style={{ backgroundColor: selected.color }}
                        />
                    )}
                    {prefix && <span className={styles.prefixText}>{prefix}</span>}
                    <span className={styles.labelText}>{displayLabel}</span>
                </span>
                <FaChevronDown
                    className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ""}`}
                />
            </button>

            {isOpen &&
                coords &&
                typeof document !== "undefined" &&
                createPortal(
                    <div
                        ref={menuRef}
                        role="listbox"
                        aria-label={ariaLabel}
                        className={`${styles.menu} ${coords.openUpwards ? styles.menuUpwards : ""}`}
                        style={{
                            top: coords.top,
                            left: coords.left,
                            width: coords.width,
                            maxHeight: coords.maxHeight,
                        }}
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                        }}
                    >
                        {options.map((opt) => {
                            const isSelected = opt.value === value;
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    className={`${styles.option} ${
                                        isSelected ? styles.optionSelected : ""
                                    }`}
                                    onClick={(e) => handleSelect(e, opt.value)}
                                >
                                    <span className={styles.optionLeft}>
                                        <span
                                            className={styles.dot}
                                            style={{ backgroundColor: opt.color }}
                                        />
                                        <span>{opt.label}</span>
                                    </span>
                                    {isSelected && (
                                        <FaCheck
                                            className={styles.optionCheck}
                                            style={{ color: opt.color }}
                                        />
                                    )}
                                </button>
                            );
                        })}
                    </div>,
                    document.body
                )}
        </div>
    );
}
