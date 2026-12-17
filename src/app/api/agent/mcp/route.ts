import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { authenticateAgentRequest } from "@/lib/agent/tokenStore";
import {
    AgentScope,
    DASHBOARD_RESOURCES,
    DashboardResource,
    getRequiredScope,
} from "@/lib/agent/scopes";
import {
    createDashboardItem,
    getDashboardOverview,
    listDashboardResource,
    ResourceNotFoundError,
    updateDashboardItem,
} from "@/lib/agent/dashboardService";
import {
    createCalculation,
    createContact,
    createContract,
    createFinance,
    createProject,
    createProjectNote,
    createProjectTask,
    createProposal,
    createWorkItem,
    getContact,
    getContract,
    getProjectDetails,
    getProposal,
    listCalculations,
    listContacts,
    listContracts,
    listFinances,
    listProjects,
    listProposals,
    listWorkItems,
    updateCalculation,
    updateContact,
    updateContract,
    updateFinance,
    updateProject,
    updateProjectNote,
    updateProjectTask,
    updateProposal,
    updateWorkItem,
} from "@/lib/agent/workspaceService";

interface McpToolDefinition {
    name: string;
    description: string;
    requiredScope: AgentScope | "any_dashboard_read";
    kind: "read" | "write";
    inputSchema: Record<string, unknown>;
}

const MCP_TOOLS: McpToolDefinition[] = [
    // ================= DASHBOARD =================
    {
        name: "get_dashboard_overview",
        description:
            "Read all authorized dashboard cards (todos, notes, events, goals, purchase) in a single call. Optional date filter (YYYY-MM-DD) filters todos and events.",
        requiredScope: "any_dashboard_read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                date: { type: "string", description: "Optional YYYY-MM-DD filter" },
            },
            additionalProperties: false,
        },
    },
    {
        name: "list_todos",
        description: "List dashboard to-do items. Optionally filter by date (YYYY-MM-DD).",
        requiredScope: "dashboard.todos:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                date: { type: "string", description: "Optional YYYY-MM-DD filter" },
                limit: { type: "number", description: "Max items (1-200)" },
            },
            additionalProperties: false,
        },
    },
    {
        name: "create_todo",
        description: "Create a new dashboard to-do item. Deletion is disabled.",
        requiredScope: "dashboard.todos:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                task: { type: "string", description: "Task description" },
                date: { type: "string", description: "Optional YYYY-MM-DD (defaults to today)" },
                isFinished: { type: "boolean", description: "Defaults to false" },
            },
            required: ["task"],
            additionalProperties: false,
        },
    },
    {
        name: "update_todo",
        description: "Update an existing dashboard to-do item (text, date, or completion status).",
        requiredScope: "dashboard.todos:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string", description: "To-do document ID" },
                task: { type: "string" },
                date: { type: "string", description: "YYYY-MM-DD" },
                isFinished: { type: "boolean" },
            },
            required: ["id"],
            additionalProperties: false,
        },
    },
    {
        name: "list_notes",
        description: "List dashboard notes.",
        requiredScope: "dashboard.notes:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: { limit: { type: "number" } },
            additionalProperties: false,
        },
    },
    {
        name: "create_note",
        description: "Create a new dashboard note. Deletion is disabled.",
        requiredScope: "dashboard.notes:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                note: { type: "string", description: "Note body text" },
                colorIndex: { type: "number", description: "Optional color index (0, 1, or 2)" },
            },
            required: ["note"],
            additionalProperties: false,
        },
    },
    {
        name: "update_note",
        description: "Update an existing dashboard note.",
        requiredScope: "dashboard.notes:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string", description: "Note document ID" },
                note: { type: "string" },
                colorIndex: { type: "number", description: "0, 1, or 2" },
            },
            required: ["id"],
            additionalProperties: false,
        },
    },
    {
        name: "list_events",
        description: "List calendar events. Optionally filter by date or fromDate/toDate (YYYY-MM-DD).",
        requiredScope: "dashboard.events:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                date: { type: "string" },
                fromDate: { type: "string" },
                toDate: { type: "string" },
                limit: { type: "number" },
            },
            additionalProperties: false,
        },
    },
    {
        name: "create_event",
        description: "Create a new calendar event. Deletion is disabled.",
        requiredScope: "dashboard.events:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                title: { type: "string" },
                date: { type: "string", description: "YYYY-MM-DD" },
                type: { type: "string", enum: ["standard", "toGo", "call", "payment"] },
            },
            required: ["title", "date"],
            additionalProperties: false,
        },
    },
    {
        name: "update_event",
        description: "Update an existing calendar event.",
        requiredScope: "dashboard.events:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string" },
                title: { type: "string" },
                date: { type: "string", description: "YYYY-MM-DD" },
                type: { type: "string", enum: ["standard", "toGo", "call", "payment"] },
            },
            required: ["id"],
            additionalProperties: false,
        },
    },
    {
        name: "list_goals",
        description: "List dashboard goals.",
        requiredScope: "dashboard.goals:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: { limit: { type: "number" } },
            additionalProperties: false,
        },
    },
    {
        name: "create_goal",
        description: "Create a new dashboard goal. Deletion is disabled.",
        requiredScope: "dashboard.goals:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                goal: { type: "string" },
                isFinished: { type: "boolean" },
            },
            required: ["goal"],
            additionalProperties: false,
        },
    },
    {
        name: "update_goal",
        description: "Update an existing dashboard goal.",
        requiredScope: "dashboard.goals:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string" },
                goal: { type: "string" },
                isFinished: { type: "boolean" },
            },
            required: ["id"],
            additionalProperties: false,
        },
    },
    {
        name: "list_purchase_items",
        description: "List dashboard shopping / purchase items.",
        requiredScope: "dashboard.purchase:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: { limit: { type: "number" } },
            additionalProperties: false,
        },
    },
    {
        name: "create_purchase_item",
        description: "Add an item to the dashboard shopping list. Deletion is disabled.",
        requiredScope: "dashboard.purchase:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                purchase: { type: "string" },
                isFinished: { type: "boolean" },
            },
            required: ["purchase"],
            additionalProperties: false,
        },
    },
    {
        name: "update_purchase_item",
        description: "Update an existing shopping list item.",
        requiredScope: "dashboard.purchase:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string" },
                purchase: { type: "string" },
                isFinished: { type: "boolean" },
            },
            required: ["id"],
            additionalProperties: false,
        },
    },

    // ================= CONTACTS =================
    {
        name: "list_contacts",
        description:
            "List saved contacts (individuals & companies) with phones, emails, address, and optional contract info. Supports filtering by type, role, or search query.",
        requiredScope: "contacts:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                type: {
                    type: "string",
                    enum: ["individual", "corporate"],
                    description: "Optional filter by individual or corporate",
                },
                role: {
                    type: "string",
                    enum: ["client", "supplier", "partner", "other"],
                    description: "Optional filter by role",
                },
                search: {
                    type: "string",
                    description: "Optional search string across name, phone, email, address, VKN/TC",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "get_contact",
        description: "Get full details of a single contact including all phones, emails, contract info, and linked projects.",
        requiredScope: "contacts:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string", description: "Contact document ID" },
            },
            required: ["id"],
            additionalProperties: false,
        },
    },
    {
        name: "create_contact",
        description:
            "Create a new contact (individual or corporate). Only 'name' is required; supports multiple phones and multiple emails. Deletion is disabled.",
        requiredScope: "contacts:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                name: { type: "string", description: "Full name or company title" },
                type: { type: "string", enum: ["individual", "corporate"] },
                role: { type: "string", enum: ["client", "supplier", "partner", "other"] },
                phone: { type: "string", description: "Shorthand for a single phone number" },
                phones: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            number: { type: "string" },
                            label: { type: "string" },
                            isPrimary: { type: "boolean" },
                        },
                        required: ["number"],
                    },
                    description: "Multiple phone numbers (first or isPrimary=true is primary)",
                },
                email: { type: "string", description: "Shorthand for a single email address" },
                emails: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            address: { type: "string" },
                            label: { type: "string" },
                            isPrimary: { type: "boolean" },
                            receiveAutoMails: { type: "boolean" },
                        },
                        required: ["address"],
                    },
                    description: "Multiple email addresses",
                },
                address: { type: "string" },
                identityOrTaxNo: { type: "string", description: "TC Kimlik No or VKN (optional)" },
                taxOffice: { type: "string", description: "Corporate tax office (optional)" },
                authorizedPerson: { type: "string", description: "Corporate authorized signer (optional)" },
                notes: { type: "string" },
            },
            required: ["name"],
            additionalProperties: false,
        },
    },
    {
        name: "update_contact",
        description:
            "Update an existing contact (name, type, role, phones, emails, address, contract fields, or notes). Automatically saves a backup before editing and syncs linked projects.",
        requiredScope: "contacts:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string", description: "Contact document ID" },
                name: { type: "string" },
                type: { type: "string", enum: ["individual", "corporate"] },
                role: { type: "string", enum: ["client", "supplier", "partner", "other"] },
                phone: { type: "string" },
                phones: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            number: { type: "string" },
                            label: { type: "string" },
                            isPrimary: { type: "boolean" },
                        },
                        required: ["number"],
                    },
                },
                email: { type: "string" },
                emails: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            address: { type: "string" },
                            label: { type: "string" },
                            isPrimary: { type: "boolean" },
                            receiveAutoMails: { type: "boolean" },
                        },
                        required: ["address"],
                    },
                },
                address: { type: "string" },
                identityOrTaxNo: { type: "string" },
                taxOffice: { type: "string" },
                authorizedPerson: { type: "string" },
                notes: { type: "string" },
            },
            required: ["id"],
            additionalProperties: false,
        },
    },

    // ================= PROJECTS =================
    {
        name: "list_projects",
        description: "List all user projects with stage, financial totals, status, and notes.",
        requiredScope: "projects:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                isComplete: { type: "boolean", description: "Optional filter by completion status" },
                stage: {
                    type: "string",
                    enum: [
                        "discovery",
                        "proposal",
                        "contract",
                        "in_progress",
                        "completed",
                        "on_hold",
                        "cancelled",
                    ],
                    description: "Optional filter by project stage",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "get_project_details",
        description:
            "Get full details of a single project including stage, notes, tasks, linked proposals/calculations (if proposals:read), and linked contracts (if contracts:read).",
        requiredScope: "projects:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string", description: "Project document ID" },
            },
            required: ["projectId"],
            additionalProperties: false,
        },
    },
    {
        name: "create_project",
        description: "Create a new project. Deletion is disabled.",
        requiredScope: "projects:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                name: { type: "string" },
                type: { type: "string", enum: ["Drawing", "Modelling", "Renovation"] },
                stage: {
                    type: "string",
                    enum: [
                        "discovery",
                        "proposal",
                        "contract",
                        "in_progress",
                        "completed",
                        "on_hold",
                        "cancelled",
                    ],
                },
                startDate: { type: "string", description: "YYYY-MM-DD" },
                agreedPayment: { type: "number" },
                targetProfit: { type: "number" },
                isComplete: { type: "boolean" },
                isBilled: { type: "boolean" },
                contactIds: {
                    type: "array",
                    items: { type: "string" },
                    description: "Optional list of contact IDs linked to this project",
                },
                notes: { type: "string" },
            },
            required: ["name"],
            additionalProperties: false,
        },
    },
    {
        name: "update_project",
        description:
            "Update an existing project's name, stage, details, payment, linked contacts (contactIds), or notes. Creates an automatic backup first.",
        requiredScope: "projects:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string", description: "Project document ID" },
                name: { type: "string" },
                type: { type: "string", enum: ["Drawing", "Modelling", "Renovation"] },
                stage: {
                    type: "string",
                    enum: [
                        "discovery",
                        "proposal",
                        "contract",
                        "in_progress",
                        "completed",
                        "on_hold",
                        "cancelled",
                    ],
                },
                startDate: { type: "string", description: "YYYY-MM-DD" },
                agreedPayment: { type: "number" },
                targetProfit: { type: "number" },
                isComplete: { type: "boolean" },
                isBilled: { type: "boolean" },
                contactIds: {
                    type: "array",
                    items: { type: "string" },
                    description: "Replace linked contact IDs for this project (empty array detaches all)",
                },
                notes: { type: "string" },
            },
            required: ["id"],
            additionalProperties: false,
        },
    },
    {
        name: "create_project_note",
        description: "Add a note inside a specific project.",
        requiredScope: "projects:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string" },
                note: { type: "string" },
            },
            required: ["projectId", "note"],
            additionalProperties: false,
        },
    },
    {
        name: "update_project_note",
        description: "Edit an existing note inside a project.",
        requiredScope: "projects:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string" },
                noteId: { type: "string" },
                note: { type: "string" },
            },
            required: ["projectId", "noteId", "note"],
            additionalProperties: false,
        },
    },
    {
        name: "create_project_task",
        description: "Add a checklist task inside a specific project.",
        requiredScope: "projects:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string" },
                title: { type: "string" },
                isCompleted: { type: "boolean" },
            },
            required: ["projectId", "title"],
            additionalProperties: false,
        },
    },
    {
        name: "update_project_task",
        description: "Update a project task's title or completion status.",
        requiredScope: "projects:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string" },
                taskId: { type: "string" },
                title: { type: "string" },
                isCompleted: { type: "boolean" },
            },
            required: ["projectId", "taskId"],
            additionalProperties: false,
        },
    },

    // ================= PROPOSALS & CALCULATOR =================
    {
        name: "list_proposals",
        description: "List saved price proposals (across all projects or for a specific projectId).",
        requiredScope: "proposals:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string", description: "Optional project ID filter" },
            },
            additionalProperties: false,
        },
    },
    {
        name: "get_proposal",
        description: "Read full details and line items of a specific saved price proposal.",
        requiredScope: "proposals:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string" },
                proposalId: { type: "string" },
            },
            required: ["projectId", "proposalId"],
            additionalProperties: false,
        },
    },
    {
        name: "create_proposal",
        description:
            "Create a new price proposal under a project. Total amount is automatically calculated by the server.",
        requiredScope: "proposals:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string" },
                name: { type: "string" },
                documentTitle: { type: "string" },
                invoiceNumber: { type: "string" },
                issueDate: { type: "string" },
                clientName: { type: "string" },
                clientEmail: { type: "string" },
                clientAddress: { type: "string" },
                isBilled: { type: "boolean" },
                showOnlyTotal: { type: "boolean" },
                status: {
                    type: "string",
                    enum: ["draft", "sent", "revised", "approved", "rejected"],
                },
                notes: { type: "string" },
                items: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            title: { type: "string" },
                            description: { type: "string" },
                            price: {
                                oneOf: [{ type: "string" }, { type: "number" }],
                                description: "Item price (number or Turkish formatted string)",
                            },
                        },
                        required: ["title", "price"],
                    },
                },
            },
            required: ["projectId", "name", "items"],
            additionalProperties: false,
        },
    },
    {
        name: "update_proposal",
        description:
            "Update an existing price proposal. An automatic backup snapshot is saved before changes, and totals are recalculated on the server.",
        requiredScope: "proposals:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string" },
                proposalId: { type: "string" },
                name: { type: "string" },
                documentTitle: { type: "string" },
                invoiceNumber: { type: "string" },
                issueDate: { type: "string" },
                clientName: { type: "string" },
                clientEmail: { type: "string" },
                clientAddress: { type: "string" },
                isBilled: { type: "boolean" },
                showOnlyTotal: { type: "boolean" },
                status: {
                    type: "string",
                    enum: ["draft", "sent", "revised", "approved", "rejected"],
                },
                notes: { type: "string" },
                items: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            id: { type: "string" },
                            itemNumber: { type: "string" },
                            title: { type: "string" },
                            description: { type: "string" },
                            price: { oneOf: [{ type: "string" }, { type: "number" }] },
                        },
                        required: ["title", "price"],
                    },
                },
            },
            required: ["projectId", "proposalId"],
            additionalProperties: false,
        },
    },
    {
        name: "list_calculations",
        description: "List saved cost calculations (across all projects or for a specific projectId).",
        requiredScope: "proposals:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: { projectId: { type: "string" } },
            additionalProperties: false,
        },
    },
    {
        name: "create_calculation",
        description:
            "Create a new saved cost calculation for a project. Financial totals (raw cost, effective profit, offered price) are calculated on the server.",
        requiredScope: "proposals:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string" },
                name: { type: "string" },
                targetProfit: { type: "number" },
                useGrossUp: { type: "boolean" },
                roundUpStep: { type: "number", enum: [0, 10, 50, 100, 250, 500, 1000, 5000] },
                items: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            name: { type: "string" },
                            description: { type: "string" },
                            rawCost: { type: "number" },
                            canBeBilled: { type: "boolean" },
                            isConsultingFee: { type: "boolean" },
                        },
                        required: ["name", "rawCost"],
                    },
                },
            },
            required: ["projectId", "name", "targetProfit", "items"],
            additionalProperties: false,
        },
    },
    {
        name: "update_calculation",
        description:
            "Update an existing cost calculation. Saves an automatic backup snapshot first and recalculates all totals on the server.",
        requiredScope: "proposals:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string" },
                calculationId: { type: "string" },
                name: { type: "string" },
                targetProfit: { type: "number" },
                useGrossUp: { type: "boolean" },
                roundUpStep: { type: "number", enum: [0, 10, 50, 100, 250, 500, 1000, 5000] },
                items: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            id: { type: "string" },
                            number: { type: "string" },
                            name: { type: "string" },
                            description: { type: "string" },
                            rawCost: { type: "number" },
                            canBeBilled: { type: "boolean" },
                            isConsultingFee: { type: "boolean" },
                        },
                        required: ["name", "rawCost"],
                    },
                },
            },
            required: ["projectId", "calculationId"],
            additionalProperties: false,
        },
    },
    {
        name: "list_work_items",
        description: "List calculator work items (invoiceWorkItems) for a specific project.",
        requiredScope: "proposals:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: { projectId: { type: "string" } },
            required: ["projectId"],
            additionalProperties: false,
        },
    },
    {
        name: "create_work_item",
        description: "Add a work item to a project's cost calculator.",
        requiredScope: "proposals:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string" },
                number: { type: "string" },
                name: { type: "string" },
                description: { type: "string" },
                rawCost: { type: "number" },
                canBeBilled: { type: "boolean" },
                isConsultingFee: { type: "boolean" },
            },
            required: ["projectId", "name", "rawCost"],
            additionalProperties: false,
        },
    },
    {
        name: "update_work_item",
        description: "Update a work item in a project's cost calculator.",
        requiredScope: "proposals:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string" },
                itemId: { type: "string" },
                number: { type: "string" },
                name: { type: "string" },
                description: { type: "string" },
                rawCost: { type: "number" },
                canBeBilled: { type: "boolean" },
                isConsultingFee: { type: "boolean" },
            },
            required: ["projectId", "itemId"],
            additionalProperties: false,
        },
    },

    // ================= CONTRACTS =================
    {
        name: "list_contracts",
        description:
            "List saved renovation contracts with kind (main/addendum), status, client name, project, date, and grand total.",
        requiredScope: "contracts:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                projectId: { type: "string", description: "Optional project ID filter" },
                status: {
                    type: "string",
                    enum: ["draft", "pending_signature", "signed", "superseded"],
                },
                contractKind: { type: "string", enum: ["main", "addendum"] },
            },
            additionalProperties: false,
        },
    },
    {
        name: "get_contract",
        description: "Read full details of a saved renovation contract including client info, scope items, installments, and clauses.",
        requiredScope: "contracts:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string", description: "Contract document ID" },
            },
            required: ["id"],
            additionalProperties: false,
        },
    },
    {
        name: "create_contract",
        description:
            "Create a new renovation contract. Subtotal and grand total are computed on the server, and installment percentages must sum to 100.",
        requiredScope: "contracts:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                contractName: { type: "string" },
                contractTitle: { type: "string" },
                contractCode: { type: "string" },
                contractDate: { type: "string", description: "DD.MM.YYYY" },
                projectName: { type: "string" },
                projectId: { type: "string" },
                proposalId: { type: "string" },
                propertyAddress: { type: "string" },
                authorizedSigner: { type: "string" },
                client: {
                    type: "object",
                    properties: {
                        type: { type: "string", enum: ["individual", "corporate"] },
                        name: { type: "string" },
                        identityOrTaxNo: { type: "string" },
                        taxOffice: { type: "string" },
                        authorizedPerson: { type: "string" },
                        address: { type: "string" },
                        phone: { type: "string" },
                        email: { type: "string" },
                    },
                    required: ["name"],
                },
                items: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            title: { type: "string" },
                            description: { type: "string" },
                            amount: { type: "number" },
                        },
                        required: ["title", "amount"],
                    },
                },
                isInvoiced: { type: "boolean" },
                contractKind: { type: "string", enum: ["main", "addendum"] },
                status: {
                    type: "string",
                    enum: ["draft", "pending_signature", "signed", "superseded"],
                },
                vatMode: { type: "string", enum: ["excluded", "included"] },
                vatRate: { type: "number" },
                showItemPrices: { type: "boolean" },
                startWithinWorkDays: { type: "number" },
                durationWorkDays: { type: "number" },
                installments: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            orderLabel: { type: "string" },
                            timing: { type: "string" },
                            percentage: { type: "number" },
                        },
                        required: ["orderLabel", "timing", "percentage"],
                    },
                },
                extraWorkMarginPercent: { type: "number" },
                warrantyYears: { type: "number" },
                cancellationPenaltyPercent: { type: "number" },
                stampTaxBearer: { type: "string", enum: ["shared", "client", "contractor"] },
                allowPortfolioUsage: { type: "boolean" },
                specialNotes: { type: "string" },
            },
            required: ["contractName", "projectName", "client", "items"],
            additionalProperties: false,
        },
    },
    {
        name: "update_contract",
        description:
            "Update an existing renovation contract. Automatically saves a backup snapshot before updating, validates installment percentages sum to 100, and recalculates totals on the server.",
        requiredScope: "contracts:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string", description: "Contract document ID" },
                contractName: { type: "string" },
                contractTitle: { type: "string" },
                contractCode: { type: "string" },
                contractDate: { type: "string", description: "DD.MM.YYYY" },
                projectName: { type: "string" },
                projectId: { type: "string" },
                propertyAddress: { type: "string" },
                authorizedSigner: { type: "string" },
                client: {
                    type: "object",
                    properties: {
                        type: { type: "string", enum: ["individual", "corporate"] },
                        name: { type: "string" },
                        identityOrTaxNo: { type: "string" },
                        taxOffice: { type: "string" },
                        authorizedPerson: { type: "string" },
                        address: { type: "string" },
                        phone: { type: "string" },
                        email: { type: "string" },
                    },
                },
                items: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            id: { type: "string" },
                            no: { type: "string" },
                            title: { type: "string" },
                            description: { type: "string" },
                            amount: { type: "number" },
                        },
                        required: ["title", "amount"],
                    },
                },
                isInvoiced: { type: "boolean" },
                contractKind: { type: "string", enum: ["main", "addendum"] },
                status: {
                    type: "string",
                    enum: ["draft", "pending_signature", "signed", "superseded"],
                },
                vatMode: { type: "string", enum: ["excluded", "included"] },
                vatRate: { type: "number" },
                showItemPrices: { type: "boolean" },
                showBankDetails: { type: "boolean" },
                startWithinWorkDays: { type: "number" },
                durationWorkDays: { type: "number" },
                installments: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            id: { type: "string" },
                            orderLabel: { type: "string" },
                            timing: { type: "string" },
                            percentage: { type: "number" },
                        },
                        required: ["orderLabel", "timing", "percentage"],
                    },
                },
                extraWorkMarginPercent: { type: "number" },
                warrantyYears: { type: "number" },
                cancellationPenaltyPercent: { type: "number" },
                stampTaxBearer: { type: "string", enum: ["shared", "client", "contractor"] },
                allowPortfolioUsage: { type: "boolean" },
                specialNotes: { type: "string" },
            },
            required: ["id"],
            additionalProperties: false,
        },
    },

    // ================= FINANCE =================
    {
        name: "list_finances",
        description:
            "List income and expense records with realized totals. Optional filters: fromDate, toDate (YYYY-MM-DD), category, status, projectId.",
        requiredScope: "finance:read",
        kind: "read",
        inputSchema: {
            type: "object",
            properties: {
                fromDate: { type: "string" },
                toDate: { type: "string" },
                category: { type: "string" },
                status: { type: "string", enum: ["Completed", "Pending", "Cancelled"] },
                projectId: { type: "string" },
                limit: { type: "number" },
            },
            additionalProperties: false,
        },
    },
    {
        name: "create_finance",
        description:
            "Create a new income or expense record. Automatically syncs project totals when category is 'Project'. Deletion is disabled.",
        requiredScope: "finance:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                date: { type: "string", description: "YYYY-MM-DD (defaults to today)" },
                transactionType: { type: "string", enum: ["Income", "Expense"] },
                category: { type: "string", description: "e.g. Project, Office, Salary, General" },
                explanation: { type: "string" },
                income: { type: "number" },
                expense: { type: "number" },
                paymentMethod: { type: "string" },
                status: { type: "string", enum: ["Completed", "Pending", "Cancelled"] },
                projectId: { type: "string" },
            },
            required: ["explanation"],
            additionalProperties: false,
        },
    },
    {
        name: "update_finance",
        description:
            "Update an existing income or expense record and automatically re-sync linked project totals.",
        requiredScope: "finance:write",
        kind: "write",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string" },
                date: { type: "string", description: "YYYY-MM-DD" },
                transactionType: { type: "string", enum: ["Income", "Expense"] },
                category: { type: "string" },
                explanation: { type: "string" },
                income: { type: "number" },
                expense: { type: "number" },
                paymentMethod: { type: "string" },
                status: { type: "string", enum: ["Completed", "Pending", "Cancelled"] },
                projectId: { type: "string" },
            },
            required: ["id"],
            additionalProperties: false,
        },
    },
];

function hasScopeForTool(scopes: AgentScope[], tool: McpToolDefinition): boolean {
    if (tool.requiredScope === "any_dashboard_read") {
        return DASHBOARD_RESOURCES.some((res) =>
            scopes.includes(getRequiredScope(res, "read"))
        );
    }
    return scopes.includes(tool.requiredScope);
}

function jsonRpcResult(id: unknown, result: unknown) {
    return NextResponse.json(
        { jsonrpc: "2.0", id: id ?? null, result },
        { status: 200 }
    );
}

function jsonRpcError(id: unknown, code: number, message: string, httpStatus = 200) {
    return NextResponse.json(
        { jsonrpc: "2.0", id: id ?? null, error: { code, message } },
        { status: httpStatus }
    );
}

const TOOL_MAP = new Map<string, McpToolDefinition>(
    MCP_TOOLS.map((tool) => [tool.name, tool])
);

const LIST_DASHBOARD_MAP: Record<string, DashboardResource> = {
    list_todos: "todos",
    list_notes: "notes",
    list_events: "events",
    list_goals: "goals",
    list_purchase_items: "purchase",
};

const CREATE_DASHBOARD_MAP: Record<string, DashboardResource> = {
    create_todo: "todos",
    create_note: "notes",
    create_event: "events",
    create_goal: "goals",
    create_purchase_item: "purchase",
};

const UPDATE_DASHBOARD_MAP: Record<string, DashboardResource> = {
    update_todo: "todos",
    update_note: "notes",
    update_event: "events",
    update_goal: "goals",
    update_purchase_item: "purchase",
};

export async function POST(req: NextRequest) {
    let body: {
        jsonrpc?: string;
        id?: unknown;
        method?: string;
        params?: Record<string, unknown>;
    };

    try {
        body = await req.json();
    } catch {
        return jsonRpcError(null, -32700, "Geçersiz JSON isteği.", 400);
    }

    const { id, method, params } = body ?? {};
    if (!method || typeof method !== "string") {
        return jsonRpcError(id, -32600, "Geçersiz JSON-RPC isteği (method eksik).", 400);
    }

    let requestedTool: McpToolDefinition | undefined;
    if (method === "tools/call") {
        const toolName = typeof params?.name === "string" ? params.name : "";
        requestedTool = TOOL_MAP.get(toolName);
    }

    const auth = await authenticateAgentRequest(req, {
        rateLimitKind: requestedTool?.kind === "write" ? "write" : "read",
    });

    if (!auth.ok) {
        return jsonRpcError(id, -32001, auth.error, auth.status);
    }

    if (method === "initialize") {
        return jsonRpcResult(id, {
            protocolVersion: "2024-11-05",
            capabilities: { tools: {} },
            serverInfo: {
                name: "cadance-dashboard-mcp",
                version: "2.0.0",
            },
        });
    }

    if (method === "notifications/initialized" || method === "ping") {
        return jsonRpcResult(id, {});
    }

    if (method === "tools/list") {
        const allowedTools = MCP_TOOLS.filter((tool) =>
            hasScopeForTool(auth.agent.scopes, tool)
        ).map((tool) => ({
            name: tool.name,
            description: tool.description,
            inputSchema: tool.inputSchema,
        }));

        return jsonRpcResult(id, { tools: allowedTools });
    }

    if (method === "tools/call") {
        const toolName = typeof params?.name === "string" ? params.name : "";
        const args = (params?.arguments ?? {}) as Record<string, unknown>;
        const tool = TOOL_MAP.get(toolName);

        if (!tool) {
            return jsonRpcError(id, -32602, `Bilinmeyen araç: ${toolName}`);
        }

        if (!hasScopeForTool(auth.agent.scopes, tool)) {
            return jsonRpcResult(id, {
                isError: true,
                content: [
                    {
                        type: "text",
                        text: `Yetki yetersiz: '${toolName}' aracı için '${tool.requiredScope}' izni gerekiyor.`,
                    },
                ],
            });
        }

        try {
            let output: unknown;

            // Dashboard tools
            if (toolName === "get_dashboard_overview") {
                output = await getDashboardOverview(auth.agent, {
                    date: typeof args.date === "string" ? args.date : undefined,
                });
            } else if (toolName in LIST_DASHBOARD_MAP) {
                output = await listDashboardResource(
                    auth.agent.ownerUid,
                    LIST_DASHBOARD_MAP[toolName],
                    {
                        date: typeof args.date === "string" ? args.date : undefined,
                        fromDate: typeof args.fromDate === "string" ? args.fromDate : undefined,
                        toDate: typeof args.toDate === "string" ? args.toDate : undefined,
                        limit: typeof args.limit === "number" ? args.limit : undefined,
                    }
                );
            } else if (toolName in CREATE_DASHBOARD_MAP) {
                output = await createDashboardItem(
                    auth.agent,
                    CREATE_DASHBOARD_MAP[toolName],
                    args
                );
            } else if (toolName in UPDATE_DASHBOARD_MAP) {
                output = await updateDashboardItem(
                    auth.agent,
                    UPDATE_DASHBOARD_MAP[toolName],
                    args
                );
            }
            // Projects tools
            else if (toolName === "list_projects") {
                output = await listProjects(auth.agent.ownerUid, {
                    isComplete:
                        typeof args.isComplete === "boolean" ? args.isComplete : undefined,
                    stage: typeof args.stage === "string" ? args.stage : undefined,
                });
            } else if (toolName === "get_project_details") {
                output = await getProjectDetails(
                    auth.agent.ownerUid,
                    String(args.projectId || ""),
                    {
                        includeProposals: auth.agent.scopes.includes("proposals:read"),
                        includeContracts: auth.agent.scopes.includes("contracts:read"),
                    }
                );
            } else if (toolName === "create_project") {
                output = await createProject(auth.agent, args);
            } else if (toolName === "update_project") {
                output = await updateProject(auth.agent, args);
            } else if (toolName === "create_project_note") {
                output = await createProjectNote(auth.agent, args);
            } else if (toolName === "update_project_note") {
                output = await updateProjectNote(auth.agent, args);
            } else if (toolName === "create_project_task") {
                output = await createProjectTask(auth.agent, args);
            } else if (toolName === "update_project_task") {
                output = await updateProjectTask(auth.agent, args);
            }
            // Proposals, Calculations, Work Items tools
            else if (toolName === "list_proposals") {
                output = await listProposals(auth.agent.ownerUid, {
                    projectId: typeof args.projectId === "string" ? args.projectId : undefined,
                });
            } else if (toolName === "get_proposal") {
                output = await getProposal(
                    auth.agent.ownerUid,
                    String(args.projectId || ""),
                    String(args.proposalId || "")
                );
            } else if (toolName === "create_proposal") {
                output = await createProposal(auth.agent, args);
            } else if (toolName === "update_proposal") {
                output = await updateProposal(auth.agent, args);
            } else if (toolName === "list_calculations") {
                output = await listCalculations(auth.agent.ownerUid, {
                    projectId: typeof args.projectId === "string" ? args.projectId : undefined,
                });
            } else if (toolName === "create_calculation") {
                output = await createCalculation(auth.agent, args);
            } else if (toolName === "update_calculation") {
                output = await updateCalculation(auth.agent, args);
            } else if (toolName === "list_work_items") {
                output = await listWorkItems(
                    auth.agent.ownerUid,
                    String(args.projectId || "")
                );
            } else if (toolName === "create_work_item") {
                output = await createWorkItem(auth.agent, args);
            } else if (toolName === "update_work_item") {
                output = await updateWorkItem(auth.agent, args);
            }
            // Contracts tools
            else if (toolName === "list_contracts") {
                output = await listContracts(auth.agent.ownerUid, {
                    projectId: typeof args.projectId === "string" ? args.projectId : undefined,
                    status: typeof args.status === "string" ? args.status : undefined,
                    contractKind:
                        typeof args.contractKind === "string" ? args.contractKind : undefined,
                });
            } else if (toolName === "get_contract") {
                output = await getContract(auth.agent.ownerUid, String(args.id || ""));
            } else if (toolName === "create_contract") {
                output = await createContract(auth.agent, args);
            } else if (toolName === "update_contract") {
                output = await updateContract(auth.agent, args);
            }
            // Finance tools
            else if (toolName === "list_finances") {
                output = await listFinances(auth.agent.ownerUid, {
                    fromDate: typeof args.fromDate === "string" ? args.fromDate : undefined,
                    toDate: typeof args.toDate === "string" ? args.toDate : undefined,
                    category: typeof args.category === "string" ? args.category : undefined,
                    status: typeof args.status === "string" ? args.status : undefined,
                    projectId: typeof args.projectId === "string" ? args.projectId : undefined,
                    limit: typeof args.limit === "number" ? args.limit : undefined,
                });
            } else if (toolName === "create_finance") {
                output = await createFinance(auth.agent, args);
            } else if (toolName === "update_finance") {
                output = await updateFinance(auth.agent, args);
            }
            // Contacts tools
            else if (toolName === "list_contacts") {
                output = await listContacts(auth.agent.ownerUid, {
                    type: typeof args.type === "string" ? args.type : undefined,
                    role: typeof args.role === "string" ? args.role : undefined,
                    search: typeof args.search === "string" ? args.search : undefined,
                });
            } else if (toolName === "get_contact") {
                output = await getContact(auth.agent.ownerUid, String(args.id || ""));
            } else if (toolName === "create_contact") {
                output = await createContact(auth.agent, args);
            } else if (toolName === "update_contact") {
                output = await updateContact(auth.agent, args);
            } else {
                return jsonRpcError(id, -32601, `Desteklenmeyen araç: ${toolName}`);
            }

            return jsonRpcResult(id, {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify(output, null, 2),
                    },
                ],
            });
        } catch (error) {
            const message =
                error instanceof ZodError
                    ? error.issues[0]?.message || "Geçersiz parametreler."
                    : error instanceof ResourceNotFoundError || error instanceof Error
                      ? error.message
                      : "İşlem sırasında bir hata oluştu.";

            return jsonRpcResult(id, {
                isError: true,
                content: [{ type: "text", text: message }],
            });
        }
    }

    return jsonRpcError(id, -32601, `Desteklenmeyen MCP metodu: ${method}`);
}

export async function GET() {
    return NextResponse.json(
        {
            name: "cadance-dashboard-mcp",
            version: "2.1.0",
            status: "ready",
            protocol: "MCP JSON-RPC 2.0 over HTTP POST",
            modules: ["dashboard", "projects", "contacts", "proposals", "contracts", "finance"],
            deleteEnabled: false,
            mailEnabled: false,
        },
        { status: 200 }
    );
}
