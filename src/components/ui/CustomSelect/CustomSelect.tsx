'use client';

import React, { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { FaChevronDown, FaCheck } from 'react-icons/fa';
import styles from './CustomSelect.module.css';

export interface SelectOption {
    value: string;
    label: string;
    subtext?: string;
    badge?: string;
    icon?: React.ReactNode;
    dotColor?: string;
    textColor?: string;
    disabled?: boolean;
}

export interface CustomSelectProps {
    id?: string;
    ariaLabel?: string;
    options: SelectOption[];
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    icon?: React.ReactNode;
    compact?: boolean;
    disabled?: boolean;
    className?: string;
    triggerClassName?: string;
    accentColor?: string;
    menuMinWidth?: number;
    emptyText?: string;
}

interface MenuCoords {
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    openUpwards: boolean;
}

export default function CustomSelect({
    id,
    ariaLabel,
    options,
    value,
    onChange,
    placeholder = 'Select an option',
    icon,
    compact = false,
    disabled = false,
    className = '',
    triggerClassName = '',
    accentColor,
    menuMinWidth = 170,
    emptyText = 'No options available',
}: CustomSelectProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
    const [menuCoords, setMenuCoords] = useState<MenuCoords | null>(null);

    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    const selectedOption = options.find((opt) => opt.value === value);

    const updatePosition = useCallback(() => {
        if (!triggerRef.current) return;
        const rect = triggerRef.current.getBoundingClientRect();
        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;
        const gap = 5;
        const preferredMaxHeight = 250;
        const margin = 10;

        const spaceBelow = viewportHeight - rect.bottom - gap - margin;
        const spaceAbove = rect.top - gap - margin;
        const openUpwards = spaceBelow < 180 && spaceAbove > spaceBelow;
        const availableHeight = Math.max(120, Math.min(preferredMaxHeight, openUpwards ? spaceAbove : spaceBelow));

        const width = Math.max(rect.width, menuMinWidth);
        const clampedLeft = Math.max(
            margin,
            Math.min(rect.left, viewportWidth - width - margin)
        );

        setMenuCoords({
            top: openUpwards ? rect.top - gap : rect.bottom + gap,
            left: clampedLeft,
            width,
            maxHeight: availableHeight,
            openUpwards,
        });
    }, [menuMinWidth]);

    useLayoutEffect(() => {
        if (!isOpen) return;
        updatePosition();
    }, [isOpen, updatePosition, options.length]);

    // Reposition on resize/scroll & handle outside clicks
    useEffect(() => {
        if (!isOpen) return;

        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            if (
                containerRef.current?.contains(target) ||
                menuRef.current?.contains(target)
            ) {
                return;
            }
            setIsOpen(false);
        };

        const handleScroll = (event: Event) => {
            // Keep menu open when user scrolls inside the dropdown menu itself
            if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
                return;
            }
            updatePosition();
        };

        const handleResize = () => updatePosition();

        document.addEventListener('mousedown', handleClickOutside);
        window.addEventListener('resize', handleResize);
        window.addEventListener('scroll', handleScroll, true);

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('scroll', handleScroll, true);
        };
    }, [isOpen, updatePosition]);

    // Reset highlighted option when opening
    useEffect(() => {
        if (!isOpen) return;
        const activeIdx = options.findIndex((opt) => opt.value === value && !opt.disabled);
        if (activeIdx >= 0) {
            setHighlightedIndex(activeIdx);
        } else {
            const firstEnabled = options.findIndex((opt) => !opt.disabled);
            setHighlightedIndex(firstEnabled);
        }
    }, [isOpen, options, value]);

    // Keep highlighted item scrolled into view
    useEffect(() => {
        if (!isOpen || highlightedIndex < 0 || !menuRef.current) return;
        const itemEl = menuRef.current.querySelector<HTMLElement>(
            `[data-option-index="${highlightedIndex}"]`
        );
        itemEl?.scrollIntoView({ block: 'nearest' });
    }, [isOpen, highlightedIndex]);

    const openMenu = () => {
        if (disabled) return;
        updatePosition();
        setIsOpen(true);
    };

    const toggleOpen = () => {
        if (disabled) return;
        if (isOpen) {
            setIsOpen(false);
        } else {
            openMenu();
        }
    };

    const handleSelect = (opt: SelectOption) => {
        if (opt.disabled) return;
        onChange(opt.value);
        setIsOpen(false);
        triggerRef.current?.focus();
    };

    const moveHighlight = (direction: 1 | -1) => {
        if (options.length === 0) return;
        let next = highlightedIndex;
        for (let i = 0; i < options.length; i++) {
            next = (next + direction + options.length) % options.length;
            if (!options[next].disabled) {
                setHighlightedIndex(next);
                return;
            }
        }
    };

    const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
        if (disabled) return;

        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                if (!isOpen) {
                    openMenu();
                } else {
                    moveHighlight(1);
                }
                break;
            case 'ArrowUp':
                e.preventDefault();
                if (!isOpen) {
                    openMenu();
                } else {
                    moveHighlight(-1);
                }
                break;
            case 'Home':
                if (isOpen) {
                    e.preventDefault();
                    const first = options.findIndex((opt) => !opt.disabled);
                    if (first >= 0) setHighlightedIndex(first);
                }
                break;
            case 'End':
                if (isOpen) {
                    e.preventDefault();
                    for (let i = options.length - 1; i >= 0; i--) {
                        if (!options[i].disabled) {
                            setHighlightedIndex(i);
                            break;
                        }
                    }
                }
                break;
            case 'Enter':
            case ' ':
                if (isOpen) {
                    e.preventDefault();
                    if (highlightedIndex >= 0 && options[highlightedIndex]) {
                        handleSelect(options[highlightedIndex]);
                    } else {
                        setIsOpen(false);
                    }
                }
                break;
            case 'Escape':
                if (isOpen) {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsOpen(false);
                }
                break;
            case 'Tab':
                if (isOpen) {
                    setIsOpen(false);
                }
                break;
            default:
                break;
        }
    };

    const containerStyle = accentColor
        ? ({ '--accent': accentColor } as React.CSSProperties)
        : undefined;

    const triggerDisplayColor = selectedOption?.textColor;

    return (
        <div
            className={`${styles.customSelectContainer} ${className}`}
            ref={containerRef}
            style={containerStyle}
        >
            <button
                ref={triggerRef}
                id={id}
                type="button"
                className={`${styles.selectTrigger} ${compact ? styles.compactTrigger : ''} ${
                    isOpen ? styles.selectTriggerActive : ''
                } ${!selectedOption ? styles.placeholderState : ''} ${triggerClassName}`}
                onClick={toggleOpen}
                onKeyDown={handleTriggerKeyDown}
                disabled={disabled}
                aria-label={ariaLabel}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
            >
                <div className={styles.triggerLeft}>
                    {selectedOption?.dotColor ? (
                        <span
                            className={styles.optionDot}
                            style={{ backgroundColor: selectedOption.dotColor }}
                            aria-hidden="true"
                        />
                    ) : selectedOption?.icon ? (
                        <span
                            className={styles.triggerIcon}
                            style={triggerDisplayColor ? { color: triggerDisplayColor } : undefined}
                        >
                            {selectedOption.icon}
                        </span>
                    ) : icon ? (
                        <span className={styles.triggerIcon}>{icon}</span>
                    ) : null}

                    <span
                        className={styles.triggerText}
                        style={triggerDisplayColor ? { color: triggerDisplayColor } : undefined}
                    >
                        {selectedOption ? selectedOption.label : placeholder}
                    </span>

                    {selectedOption?.badge && (
                        <span className={styles.triggerBadge}>{selectedOption.badge}</span>
                    )}
                </div>
                <FaChevronDown
                    className={`${styles.chevronIcon} ${isOpen ? styles.chevronOpen : ''}`}
                    aria-hidden="true"
                />
            </button>

            {isOpen &&
                menuCoords &&
                typeof document !== 'undefined' &&
                createPortal(
                    <div
                        ref={menuRef}
                        className={`${styles.dropdownMenu} ${
                            menuCoords.openUpwards ? styles.dropdownUpwards : ''
                        }`}
                        style={{
                            ...(containerStyle || {}),
                            top: `${menuCoords.top}px`,
                            left: `${menuCoords.left}px`,
                            width: `${menuCoords.width}px`,
                            maxHeight: `${menuCoords.maxHeight}px`,
                        }}
                        role="listbox"
                        aria-label={ariaLabel || placeholder}
                    >
                        {options.length === 0 ? (
                            <div className={styles.emptyOptions}>{emptyText}</div>
                        ) : (
                            options.map((option, index) => {
                                const isSelected = option.value === value;
                                const isHighlighted = index === highlightedIndex;
                                return (
                                    <button
                                        key={`${option.value}-${index}`}
                                        data-option-index={index}
                                        type="button"
                                        disabled={option.disabled}
                                        className={`${styles.optionItem} ${
                                            isSelected ? styles.optionSelected : ''
                                        } ${isHighlighted ? styles.optionHighlighted : ''}`}
                                        onMouseEnter={() => !option.disabled && setHighlightedIndex(index)}
                                        onClick={() => handleSelect(option)}
                                        role="option"
                                        aria-selected={isSelected}
                                    >
                                        <div className={styles.optionLeft}>
                                            <div className={styles.optionLabelRow}>
                                                {option.dotColor && (
                                                    <span
                                                        className={styles.optionDot}
                                                        style={{ backgroundColor: option.dotColor }}
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                {option.icon && (
                                                    <span
                                                        className={styles.optionIcon}
                                                        style={
                                                            option.textColor
                                                                ? { color: option.textColor }
                                                                : undefined
                                                        }
                                                    >
                                                        {option.icon}
                                                    </span>
                                                )}
                                                <span
                                                    className={styles.optionLabel}
                                                    style={
                                                        option.textColor
                                                            ? { color: option.textColor }
                                                            : undefined
                                                    }
                                                >
                                                    {option.label}
                                                </span>
                                                {option.badge && (
                                                    <span className={styles.optionBadge}>
                                                        {option.badge}
                                                    </span>
                                                )}
                                            </div>
                                            {option.subtext && (
                                                <span className={styles.optionSubtext}>
                                                    {option.subtext}
                                                </span>
                                            )}
                                        </div>
                                        {isSelected && <FaCheck className={styles.checkIcon} />}
                                    </button>
                                );
                            })
                        )}
                    </div>,
                    document.body
                )}
        </div>
    );
}
