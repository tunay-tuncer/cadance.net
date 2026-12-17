'use client';

// DEPENDENCIES
import Link from "next/link";
import { ReactNode, useState, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import {
    MdMenu,
    MdClose,
    MdHome,
    MdDashboard,
    MdAttachMoney,
    MdWorkOutline,
    MdPeopleOutline,
    MdMailOutline,
    MdChair,
    MdArchitecture,
    MdApps,
} from "react-icons/md";
import { BsPiggyBank } from "react-icons/bs";
import { TbCalculator, TbFileInvoice, TbFileCertificate } from "react-icons/tb";
import { FaChevronDown } from "react-icons/fa";
// STYLES
import styles from "./Navbar.module.css";
// COMPONENTS
import User from "@/app/(home)/login/_components/User";
import { useAuth } from "@/context/AuthContext";

interface NavbarProps {
    currencySlot?: ReactNode;
}

const Navbar = ({ currencySlot }: NavbarProps) => {
    const { user } = useAuth();
    const pathname = usePathname();
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
    const [isproposalsDropdownOpen, setIsproposalsDropdownOpen] = useState<boolean>(false);
    const [isMobileproposalsOpen, setIsMobileproposalsOpen] = useState<boolean>(false);
    const [isCadanceDropdownOpen, setIsCadanceDropdownOpen] = useState<boolean>(false);
    const [isMobileCadanceOpen, setIsMobileCadanceOpen] = useState<boolean>(false);
    const navRef = useRef<HTMLElement>(null);
    const dropdownTimerRef = useRef<NodeJS.Timeout | null>(null);
    const cadanceDropdownTimerRef = useRef<NodeJS.Timeout | null>(null);

    const handleMouseEnterproposals = () => {
        if (dropdownTimerRef.current) clearTimeout(dropdownTimerRef.current);
        setIsCadanceDropdownOpen(false);
        setIsproposalsDropdownOpen(true);
    };

    const handleMouseLeaveproposals = () => {
        dropdownTimerRef.current = setTimeout(() => {
            setIsproposalsDropdownOpen(false);
        }, 150);
    };

    const handleMouseEnterCadance = () => {
        if (cadanceDropdownTimerRef.current) clearTimeout(cadanceDropdownTimerRef.current);
        setIsproposalsDropdownOpen(false);
        setIsCadanceDropdownOpen(true);
    };

    const handleMouseLeaveCadance = () => {
        cadanceDropdownTimerRef.current = setTimeout(() => {
            setIsCadanceDropdownOpen(false);
        }, 150);
    };

    useEffect(() => {
        return () => {
            if (dropdownTimerRef.current) clearTimeout(dropdownTimerRef.current);
            if (cadanceDropdownTimerRef.current) clearTimeout(cadanceDropdownTimerRef.current);
        };
    }, []);

    // Close mobile menu and dropdowns on pathname change
    useEffect(() => {
        setIsMobileMenuOpen(false);
        setIsproposalsDropdownOpen(false);
        setIsCadanceDropdownOpen(false);
    }, [pathname]);

    // Close when clicking outside navbar or on Escape key
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (navRef.current && !navRef.current.contains(event.target as Node)) {
                setIsMobileMenuOpen(false);
                setIsproposalsDropdownOpen(false);
                setIsCadanceDropdownOpen(false);
            }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                setIsMobileMenuOpen(false);
                setIsproposalsDropdownOpen(false);
                setIsCadanceDropdownOpen(false);
            }
        };

        if (isMobileMenuOpen || isproposalsDropdownOpen || isCadanceDropdownOpen) {
            document.addEventListener("mousedown", handleClickOutside);
            document.addEventListener("keydown", handleKeyDown);
        }

        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [isMobileMenuOpen, isproposalsDropdownOpen, isCadanceDropdownOpen]);

    return (
        <nav className={styles.navBar} ref={navRef}>
            {/* MOBILE HAMBURGER BUTTON */}
            <button
                type="button"
                className={styles.mobileHamburgerBtn}
                onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                aria-label={isMobileMenuOpen ? "Gezinme menüsünü kapat" : "Gezinme menüsünü aç"}
                aria-expanded={isMobileMenuOpen}
            >
                {isMobileMenuOpen ? <MdClose size={22} /> : <MdMenu size={22} />}
            </button>

            {/* DESKTOP NAV LINKS */}
            <div className={styles.navContainer}>
                <Link
                    href={"/"}
                    className={pathname === "/" ? styles.activeNavLink : ""}
                >
                    ANA SAYFA
                </Link>
                {user && (
                    <Link
                        href={"/dashboard"}
                        className={pathname === "/dashboard" ? styles.activeNavLink : ""}
                    >
                        PANEL
                    </Link>
                )}
                {user && (
                    <Link
                        href={"/projects"}
                        className={pathname?.startsWith("/projects") ? styles.activeNavLink : ""}
                    >
                        PROJELER
                    </Link>
                )}
                {user && (
                    <Link
                        href={"/contacts"}
                        className={pathname?.startsWith("/contacts") ? styles.activeNavLink : ""}
                    >
                        KİŞİLER
                    </Link>
                )}
                {user && (
                    <Link
                        href={"/finance"}
                        className={pathname === "/finance" ? styles.activeNavLink : ""}
                    >
                        FİNANS
                    </Link>
                )}

                {user && (
                    <div
                        className={styles.proposalsDropdownWrapper}
                        onMouseEnter={handleMouseEnterproposals}
                        onMouseLeave={handleMouseLeaveproposals}
                    >
                        <button
                            type="button"
                            className={`${styles.navDropdownTrigger} ${pathname?.startsWith("/proposals") || pathname?.startsWith("/invoice") || pathname?.startsWith("/contracts") ? styles.activeNavLink : ""
                                }`}
                            onClick={() => setIsproposalsDropdownOpen((prev) => !prev)}
                            aria-expanded={isproposalsDropdownOpen}
                        >
                            <span>BELGELER</span>
                            <FaChevronDown
                                size={9}
                                className={`${styles.dropdownChevron} ${isproposalsDropdownOpen ? styles.dropdownChevronOpen : ""
                                    }`}
                            />
                        </button>

                        {isproposalsDropdownOpen && (
                            <div className={styles.proposalsDropdownMenu}>
                                <Link
                                    href="/proposals/calculator"
                                    className={`${styles.dropdownItem} ${pathname === "/proposals/calculator" || pathname === "/invoice/calculator" ? styles.activeDropdownItem : ""
                                        }`}
                                    onClick={() => setIsproposalsDropdownOpen(false)}
                                >
                                    <TbCalculator size={18} className={styles.dropdownItemIcon} />
                                    <div className={styles.dropdownItemText}>
                                        <span className={styles.dropdownItemTitle}>Teklif Hesaplayıcı</span>
                                        <span className={styles.dropdownItemDesc}>İş kalemi ve maliyet hesaplayıcı</span>
                                    </div>
                                </Link>
                                <Link
                                    href="/proposals"
                                    className={`${styles.dropdownItem} ${pathname === "/proposals" || pathname === "/invoice" ? styles.activeDropdownItem : ""
                                        }`}
                                    onClick={() => setIsproposalsDropdownOpen(false)}
                                >
                                    <TbFileInvoice size={18} className={styles.dropdownItemIcon} />
                                    <div className={styles.dropdownItemText}>
                                        <span className={styles.dropdownItemTitle}>Teklif Oluşturucu</span>
                                        <span className={styles.dropdownItemDesc}>Canlı PDF teklif & fatura</span>
                                    </div>
                                </Link>
                                <Link
                                    href="/contracts"
                                    className={`${styles.dropdownItem} ${pathname?.startsWith("/contracts") ? styles.activeDropdownItem : ""
                                        }`}
                                    onClick={() => setIsproposalsDropdownOpen(false)}
                                >
                                    <TbFileCertificate size={18} className={styles.dropdownItemIcon} />
                                    <div className={styles.dropdownItemText}>
                                        <span className={styles.dropdownItemTitle}>Sözleşme Oluşturucu</span>
                                        <span className={styles.dropdownItemDesc}>Anahtar teslim tadilat sözleşmesi</span>
                                    </div>
                                </Link>
                            </div>
                        )}
                    </div>
                )}

                {user && (
                    <Link
                        href={"/mail"}
                        className={pathname?.startsWith("/mail") ? styles.activeNavLink : ""}
                    >
                        E-POSTA
                    </Link>
                )}
                {user && (
                    <div
                        className={styles.proposalsDropdownWrapper}
                        onMouseEnter={handleMouseEnterCadance}
                        onMouseLeave={handleMouseLeaveCadance}
                    >
                        <button
                            type="button"
                            className={styles.navDropdownTrigger}
                            onClick={() => {
                                setIsproposalsDropdownOpen(false);
                                setIsCadanceDropdownOpen((prev) => !prev);
                            }}
                            aria-expanded={isCadanceDropdownOpen}
                        >
                            <span>CADANCE</span>
                            <FaChevronDown
                                size={9}
                                className={`${styles.dropdownChevron} ${isCadanceDropdownOpen ? styles.dropdownChevronOpen : ""
                                    }`}
                            />
                        </button>

                        {isCadanceDropdownOpen && (
                            <div className={styles.proposalsDropdownMenu}>
                                <a
                                    href="https://furniture.cadance.net/"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={styles.dropdownItem}
                                    onClick={() => setIsCadanceDropdownOpen(false)}
                                >
                                    <MdChair size={18} className={styles.dropdownItemIcon} />
                                    <div className={styles.dropdownItemText}>
                                        <span className={styles.dropdownItemTitle}>CADANCE FURNITURE</span>
                                        <span className={styles.dropdownItemDesc}>furniture.cadance.net</span>
                                    </div>
                                </a>
                                <a
                                    href="https://plan.cadance.net/"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={styles.dropdownItem}
                                    onClick={() => setIsCadanceDropdownOpen(false)}
                                >
                                    <MdArchitecture size={18} className={styles.dropdownItemIcon} />
                                    <div className={styles.dropdownItemText}>
                                        <span className={styles.dropdownItemTitle}>CADANCE PLAN</span>
                                        <span className={styles.dropdownItemDesc}>plan.cadance.net</span>
                                    </div>
                                </a>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Render the pre-rendered Server Component slot if user is logged in (desktop) */}
            {user && currencySlot}

            <User />

            {/* MOBILE COLLAPSIBLE DRAWER */}
            {isMobileMenuOpen && (
                <div className={styles.mobileMenuDrawer}>
                    <div className={styles.mobileLinksList}>
                        <Link
                            href={"/"}
                            className={`${styles.mobileNavLink} ${pathname === "/" ? styles.activeMobileLink : ""}`}
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            <MdHome size={18} className={styles.mobileLinkIcon} />
                            <span>ANA SAYFA</span>
                        </Link>
                        {user && (
                            <Link
                                href={"/dashboard"}
                                className={`${styles.mobileNavLink} ${pathname === "/dashboard" ? styles.activeMobileLink : ""}`}
                                onClick={() => setIsMobileMenuOpen(false)}
                            >
                                <MdDashboard size={18} className={styles.mobileLinkIcon} />
                                <span>PANEL</span>
                            </Link>
                        )}
                        {user && (
                            <Link
                                href={"/projects"}
                                className={`${styles.mobileNavLink} ${pathname?.startsWith("/projects") ? styles.activeMobileLink : ""}`}
                                onClick={() => setIsMobileMenuOpen(false)}
                            >
                                <MdWorkOutline size={18} className={styles.mobileLinkIcon} />
                                <span>PROJELER</span>
                            </Link>
                        )}
                        {user && (
                            <Link
                                href={"/contacts"}
                                className={`${styles.mobileNavLink} ${pathname?.startsWith("/contacts") ? styles.activeMobileLink : ""}`}
                                onClick={() => setIsMobileMenuOpen(false)}
                            >
                                <MdPeopleOutline size={18} className={styles.mobileLinkIcon} />
                                <span>KİŞİLER</span>
                            </Link>
                        )}
                        {user && (
                            <Link
                                href={"/finance"}
                                className={`${styles.mobileNavLink} ${pathname === "/finance" ? styles.activeMobileLink : ""}`}
                                onClick={() => setIsMobileMenuOpen(false)}
                            >
                                <MdAttachMoney size={18} className={styles.mobileLinkIcon} />
                                <span>FİNANS</span>
                            </Link>
                        )}
                        {/* {user && (
                            <Link
                                href={"/investment"}
                                className={`${styles.mobileNavLink} ${pathname === "/investment" ? styles.activeMobileLink : ""}`}
                                onClick={() => setIsMobileMenuOpen(false)}
                            >
                                <BsPiggyBank size={18} className={styles.mobileLinkIcon} />
                                <span>YATIRIM</span>
                            </Link>
                        )} */}
                        {user && (
                            <div className={styles.mobileCollapsibleWrapper}>
                                <button
                                    type="button"
                                    className={`${styles.mobileNavLink} ${styles.mobileCollapsibleTrigger} ${pathname?.startsWith("/proposals") || pathname?.startsWith("/invoice") || pathname?.startsWith("/contracts") ? styles.activeMobileLink : ""
                                        }`}
                                    onClick={() => setIsMobileproposalsOpen((prev) => !prev)}
                                >
                                    <div className={styles.mobileCollapsibleTitle}>
                                        <TbFileInvoice size={18} className={styles.mobileLinkIcon} />
                                        <span>BELGELER</span>
                                    </div>
                                    <FaChevronDown
                                        size={11}
                                        className={`${styles.dropdownChevron} ${isMobileproposalsOpen ? styles.dropdownChevronOpen : ""
                                            }`}
                                    />
                                </button>

                                {isMobileproposalsOpen && (
                                    <div className={styles.mobileSubLinks}>
                                        <Link
                                            href="/proposals/calculator"
                                            className={`${styles.mobileSubNavLink} ${pathname === "/proposals/calculator" || pathname === "/invoice/calculator" ? styles.activeMobileSubLink : ""
                                                }`}
                                            onClick={() => setIsMobileMenuOpen(false)}
                                        >
                                            <TbCalculator size={16} />
                                            <span>Teklif Hesaplayıcı</span>
                                        </Link>
                                        <Link
                                            href="/proposals"
                                            className={`${styles.mobileSubNavLink} ${pathname === "/proposals" || pathname === "/invoice" ? styles.activeMobileSubLink : ""
                                                }`}
                                            onClick={() => setIsMobileMenuOpen(false)}
                                        >
                                            <TbFileInvoice size={16} />
                                            <span>Teklif Oluşturucu</span>
                                        </Link>
                                        <Link
                                            href="/contracts"
                                            className={`${styles.mobileSubNavLink} ${pathname?.startsWith("/contracts") ? styles.activeMobileSubLink : ""
                                                }`}
                                            onClick={() => setIsMobileMenuOpen(false)}
                                        >
                                            <TbFileCertificate size={16} />
                                            <span>Sözleşme Oluşturucu</span>
                                        </Link>
                                    </div>
                                )}
                            </div>
                        )}

                        {user && (
                            <Link
                                href={"/mail"}
                                className={`${styles.mobileNavLink} ${pathname?.startsWith("/mail") ? styles.activeMobileLink : ""}`}
                                onClick={() => setIsMobileMenuOpen(false)}
                            >
                                <MdMailOutline size={18} className={styles.mobileLinkIcon} />
                                <span>E-POSTA</span>
                            </Link>
                        )}
                        {user && (
                            <div className={styles.mobileCollapsibleWrapper}>
                                <button
                                    type="button"
                                    className={`${styles.mobileNavLink} ${styles.mobileCollapsibleTrigger}`}
                                    onClick={() => setIsMobileCadanceOpen((prev) => !prev)}
                                    aria-expanded={isMobileCadanceOpen}
                                >
                                    <div className={styles.mobileCollapsibleTitle}>
                                        <MdApps size={18} className={styles.mobileLinkIcon} />
                                        <span>CADANCE</span>
                                    </div>
                                    <FaChevronDown
                                        size={11}
                                        className={`${styles.dropdownChevron} ${isMobileCadanceOpen ? styles.dropdownChevronOpen : ""
                                            }`}
                                    />
                                </button>

                                {isMobileCadanceOpen && (
                                    <div className={styles.mobileSubLinks}>
                                        <a
                                            href="https://furniture.cadance.net/"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={styles.mobileSubNavLink}
                                            onClick={() => setIsMobileMenuOpen(false)}
                                        >
                                            <MdChair size={16} />
                                            <span>CADANCE FURNITURE</span>
                                        </a>
                                        <a
                                            href="https://plan.cadance.net/"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={styles.mobileSubNavLink}
                                            onClick={() => setIsMobileMenuOpen(false)}
                                        >
                                            <MdArchitecture size={16} />
                                            <span>CADANCE PLAN</span>
                                        </a>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {user && currencySlot && (
                        <div className={styles.mobileCurrencySlot}>
                            {currencySlot}
                        </div>
                    )}
                </div>
            )}
        </nav>
    );
};

export default Navbar;