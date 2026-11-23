export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          brand_name: string
          company_address: string | null
          company_email: string | null
          company_id: string
          company_name: string
          company_phone: string | null
          day_start: string
          id: number
          office_sees_financials: boolean
          tax_rate: number
          tier_names: string[]
          time_zone: string
          updated_at: string
        }
        Insert: {
          brand_name?: string
          company_address?: string | null
          company_email?: string | null
          company_id?: string
          company_name?: string
          company_phone?: string | null
          day_start?: string
          id?: number
          office_sees_financials?: boolean
          tax_rate?: number
          tier_names?: string[]
          time_zone?: string
          updated_at?: string
        }
        Update: {
          brand_name?: string
          company_address?: string | null
          company_email?: string | null
          company_id?: string
          company_name?: string
          company_phone?: string | null
          day_start?: string
          id?: number
          office_sees_financials?: boolean
          tax_rate?: number
          tier_names?: string[]
          time_zone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_roles: {
        Row: {
          company_id: string
          created_at: string
          id: string
          name: string
          sort: number
        }
        Insert: {
          company_id?: string
          created_at?: string
          id?: string
          name: string
          sort?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "assistant_roles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor: string | null
          company_id: string | null
          created_at: string
          details: Json
          entity: string | null
          entity_id: string | null
          id: string
        }
        Insert: {
          action: string
          actor?: string | null
          company_id?: string | null
          created_at?: string
          details?: Json
          entity?: string | null
          entity_id?: string | null
          id?: string
        }
        Update: {
          action?: string
          actor?: string | null
          company_id?: string | null
          created_at?: string
          details?: Json
          entity?: string | null
          entity_id?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          id: string
          is_demo: boolean
          name: string
          plan: string
          slug: string | null
          status: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_demo?: boolean
          name: string
          plan?: string
          slug?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_demo?: boolean
          name?: string
          plan?: string
          slug?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      crew_members: {
        Row: {
          company_id: string
          crew_id: string
          employee_id: string
        }
        Insert: {
          company_id?: string
          crew_id: string
          employee_id: string
        }
        Update: {
          company_id?: string
          crew_id?: string
          employee_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crew_members_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_members_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_members_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      crews: {
        Row: {
          company_id: string
          created_at: string
          id: string
          name: string
        }
        Insert: {
          company_id?: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "crews_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          account_manager: string | null
          address2: string | null
          alt_phone: string | null
          billing_address: string | null
          billing_city: string | null
          billing_state: string | null
          billing_zip: string | null
          cell_phone: string | null
          company: string | null
          company_id: string
          county: string | null
          created_at: string
          created_by: string | null
          custom: Json
          customer_number: number
          email: string | null
          email2: string | null
          fax: string | null
          first_name: string | null
          home_phone: string | null
          id: string
          is_demo: boolean
          kind: string
          legacy_id: string | null
          misc1: string | null
          misc2: string | null
          misc3: string | null
          name: string
          notes: string | null
          office_phone: string | null
          phone: string | null
          price_level_id: string | null
          ref_code: string | null
          salutation: string | null
          tags: string[]
          tax_code_id: string | null
          updated_at: string
        }
        Insert: {
          account_manager?: string | null
          address2?: string | null
          alt_phone?: string | null
          billing_address?: string | null
          billing_city?: string | null
          billing_state?: string | null
          billing_zip?: string | null
          cell_phone?: string | null
          company?: string | null
          company_id?: string
          county?: string | null
          created_at?: string
          created_by?: string | null
          custom?: Json
          customer_number?: number
          email?: string | null
          email2?: string | null
          fax?: string | null
          first_name?: string | null
          home_phone?: string | null
          id?: string
          is_demo?: boolean
          kind?: string
          legacy_id?: string | null
          misc1?: string | null
          misc2?: string | null
          misc3?: string | null
          name: string
          notes?: string | null
          office_phone?: string | null
          phone?: string | null
          price_level_id?: string | null
          ref_code?: string | null
          salutation?: string | null
          tags?: string[]
          tax_code_id?: string | null
          updated_at?: string
        }
        Update: {
          account_manager?: string | null
          address2?: string | null
          alt_phone?: string | null
          billing_address?: string | null
          billing_city?: string | null
          billing_state?: string | null
          billing_zip?: string | null
          cell_phone?: string | null
          company?: string | null
          company_id?: string
          county?: string | null
          created_at?: string
          created_by?: string | null
          custom?: Json
          customer_number?: number
          email?: string | null
          email2?: string | null
          fax?: string | null
          first_name?: string | null
          home_phone?: string | null
          id?: string
          is_demo?: boolean
          kind?: string
          legacy_id?: string | null
          misc1?: string | null
          misc2?: string | null
          misc3?: string | null
          name?: string
          notes?: string | null
          office_phone?: string | null
          phone?: string | null
          price_level_id?: string | null
          ref_code?: string | null
          salutation?: string | null
          tags?: string[]
          tax_code_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_price_level_id_fkey"
            columns: ["price_level_id"]
            isOneToOne: false
            referencedRelation: "price_levels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_tax_code_id_fkey"
            columns: ["tax_code_id"]
            isOneToOne: false
            referencedRelation: "tax_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          active: boolean
          color: string
          company_id: string
          created_at: string
          email: string | null
          employee_code: string | null
          full_name: string
          id: string
          initials: string | null
          is_demo: boolean
          phone: string | null
          skills: string[]
          updated_at: string
          user_id: string | null
        }
        Insert: {
          active?: boolean
          color?: string
          company_id?: string
          created_at?: string
          email?: string | null
          employee_code?: string | null
          full_name: string
          id?: string
          initials?: string | null
          is_demo?: boolean
          phone?: string | null
          skills?: string[]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          active?: boolean
          color?: string
          company_id?: string
          created_at?: string
          email?: string | null
          employee_code?: string | null
          full_name?: string
          id?: string
          initials?: string | null
          is_demo?: boolean
          phone?: string | null
          skills?: string[]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment: {
        Row: {
          building_location: string | null
          capacity: string | null
          category: Database["public"]["Enums"]["equipment_category"]
          category_review: boolean
          company_id: string
          created_at: string
          created_by: string | null
          data_plate_path: string | null
          equipment_type: string
          id: string
          install_date: string | null
          is_demo: boolean
          legacy_id: string | null
          location_id: string
          manufacturer: string | null
          model: string | null
          name: string | null
          notes: string | null
          refrigerant: string | null
          serial: string | null
          status: string
          updated_at: string
          warranty_expires: string | null
        }
        Insert: {
          building_location?: string | null
          capacity?: string | null
          category?: Database["public"]["Enums"]["equipment_category"]
          category_review?: boolean
          company_id?: string
          created_at?: string
          created_by?: string | null
          data_plate_path?: string | null
          equipment_type: string
          id?: string
          install_date?: string | null
          is_demo?: boolean
          legacy_id?: string | null
          location_id: string
          manufacturer?: string | null
          model?: string | null
          name?: string | null
          notes?: string | null
          refrigerant?: string | null
          serial?: string | null
          status?: string
          updated_at?: string
          warranty_expires?: string | null
        }
        Update: {
          building_location?: string | null
          capacity?: string | null
          category?: Database["public"]["Enums"]["equipment_category"]
          category_review?: boolean
          company_id?: string
          created_at?: string
          created_by?: string | null
          data_plate_path?: string | null
          equipment_type?: string
          id?: string
          install_date?: string | null
          is_demo?: boolean
          legacy_id?: string | null
          location_id?: string
          manufacturer?: string | null
          model?: string | null
          name?: string | null
          notes?: string | null
          refrigerant?: string | null
          serial?: string | null
          status?: string
          updated_at?: string
          warranty_expires?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "equipment_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_settings: {
        Row: {
          company_id: string
          id: number
          labor_cost_rate: number | null
          updated_at: string
        }
        Insert: {
          company_id?: string
          id?: number
          labor_cost_rate?: number | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          id?: number
          labor_cost_rate?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_settings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_audit_log: {
        Row: {
          action: string
          actor_user_id: string | null
          changed_fields: Json
          company_id: string
          created_at: string
          id: string
          reason: string | null
          table_name: string
          worker_id: string | null
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          changed_fields?: Json
          company_id: string
          created_at?: string
          id?: string
          reason?: string | null
          table_name: string
          worker_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          changed_fields?: Json
          company_id?: string
          created_at?: string
          id?: string
          reason?: string | null
          table_name?: string
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hr_audit_log_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_locations: {
        Row: {
          company_id: string
          created_at: string
          employee_id: string | null
          id: string
          is_demo: boolean
          kind: string
          name: string
        }
        Insert: {
          company_id?: string
          created_at?: string
          employee_id?: string | null
          id?: string
          is_demo?: boolean
          kind?: string
          name: string
        }
        Update: {
          company_id?: string
          created_at?: string
          employee_id?: string | null
          id?: string
          is_demo?: boolean
          kind?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_locations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_locations_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          actor: string | null
          change: number
          company_id: string
          created_at: string
          id: string
          is_demo: boolean
          item_id: string
          location_id: string
          note: string | null
          reason: string
          work_order_id: string | null
        }
        Insert: {
          actor?: string | null
          change: number
          company_id?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          item_id: string
          location_id: string
          note?: string | null
          reason: string
          work_order_id?: string | null
        }
        Update: {
          actor?: string | null
          change?: number
          company_id?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          item_id?: string
          location_id?: string
          note?: string | null
          reason?: string
          work_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "price_book_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_stock: {
        Row: {
          company_id: string
          item_id: string
          location_id: string
          min_qty: number | null
          qty: number
        }
        Insert: {
          company_id?: string
          item_id: string
          location_id: string
          min_qty?: number | null
          qty?: number
        }
        Update: {
          company_id?: string
          item_id?: string
          location_id?: string
          min_qty?: number | null
          qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "inventory_stock_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_stock_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "price_book_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_stock_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount_paid: number
          company_id: string
          created_at: string
          created_by: string | null
          customer_id: string
          due_at: string | null
          id: string
          issued_at: string | null
          number: string | null
          status: string
          subtotal: number
          tax: number
          total: number
          updated_at: string
          work_order_id: string
        }
        Insert: {
          amount_paid?: number
          company_id?: string
          created_at?: string
          created_by?: string | null
          customer_id: string
          due_at?: string | null
          id?: string
          issued_at?: string | null
          number?: string | null
          status?: string
          subtotal?: number
          tax?: number
          total?: number
          updated_at?: string
          work_order_id: string
        }
        Update: {
          amount_paid?: number
          company_id?: string
          created_at?: string
          created_by?: string | null
          customer_id?: string
          due_at?: string | null
          id?: string
          issued_at?: string | null
          number?: string | null
          status?: string
          subtotal?: number
          tax?: number
          total?: number
          updated_at?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      job_drive_times: {
        Row: {
          company_id: string | null
          duration_s: number | null
          fetched_at: string
          leave_by: string | null
          source_key: string
          work_order_id: string
        }
        Insert: {
          company_id?: string | null
          duration_s?: number | null
          fetched_at?: string
          leave_by?: string | null
          source_key: string
          work_order_id: string
        }
        Update: {
          company_id?: string | null
          duration_s?: number | null
          fetched_at?: string
          leave_by?: string | null
          source_key?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_drive_times_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_drive_times_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: true
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      job_group_line_items: {
        Row: {
          company_id: string
          description: string
          id: string
          job_group_id: string
          line_type: Database["public"]["Enums"]["line_type"]
          price_book_item_id: string | null
          qty: number
          unit_price: number
        }
        Insert: {
          company_id?: string
          description: string
          id?: string
          job_group_id: string
          line_type?: Database["public"]["Enums"]["line_type"]
          price_book_item_id?: string | null
          qty?: number
          unit_price?: number
        }
        Update: {
          company_id?: string
          description?: string
          id?: string
          job_group_id?: string
          line_type?: Database["public"]["Enums"]["line_type"]
          price_book_item_id?: string | null
          qty?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "job_group_line_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_group_line_items_job_group_id_fkey"
            columns: ["job_group_id"]
            isOneToOne: false
            referencedRelation: "job_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_group_line_items_price_book_item_id_fkey"
            columns: ["price_book_item_id"]
            isOneToOne: false
            referencedRelation: "price_book_items"
            referencedColumns: ["id"]
          },
        ]
      }
      job_groups: {
        Row: {
          active: boolean
          color: string
          company_id: string
          created_at: string
          default_checklist: string[]
          default_description: string | null
          default_duration_min: number
          default_instructions: string | null
          default_priority: Database["public"]["Enums"]["wo_priority"]
          id: string
          is_demo: boolean
          is_task_group: boolean
          name: string
          required_fields: string[]
          updated_at: string
        }
        Insert: {
          active?: boolean
          color?: string
          company_id?: string
          created_at?: string
          default_checklist?: string[]
          default_description?: string | null
          default_duration_min?: number
          default_instructions?: string | null
          default_priority?: Database["public"]["Enums"]["wo_priority"]
          id?: string
          is_demo?: boolean
          is_task_group?: boolean
          name: string
          required_fields?: string[]
          updated_at?: string
        }
        Update: {
          active?: boolean
          color?: string
          company_id?: string
          created_at?: string
          default_checklist?: string[]
          default_description?: string | null
          default_duration_min?: number
          default_instructions?: string | null
          default_priority?: Database["public"]["Enums"]["wo_priority"]
          id?: string
          is_demo?: boolean
          is_task_group?: boolean
          name?: string
          required_fields?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_groups_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      labor_types: {
        Row: {
          company_id: string
          created_at: string
          id: string
          name: string
          sort: number
        }
        Insert: {
          company_id?: string
          created_at?: string
          id?: string
          name: string
          sort?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "labor_types_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          access_notes: string | null
          address: string
          city: string | null
          company_id: string
          created_at: string
          customer_id: string
          directions: string | null
          id: string
          is_demo: boolean
          label: string | null
          legacy_id: string | null
          pets: string | null
          state: string | null
          updated_at: string
          zip: string | null
        }
        Insert: {
          access_notes?: string | null
          address: string
          city?: string | null
          company_id?: string
          created_at?: string
          customer_id: string
          directions?: string | null
          id?: string
          is_demo?: boolean
          label?: string | null
          legacy_id?: string | null
          pets?: string | null
          state?: string | null
          updated_at?: string
          zip?: string | null
        }
        Update: {
          access_notes?: string | null
          address?: string
          city?: string | null
          company_id?: string
          created_at?: string
          customer_id?: string
          directions?: string | null
          id?: string
          is_demo?: boolean
          label?: string | null
          legacy_id?: string | null
          pets?: string | null
          state?: string | null
          updated_at?: string
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "locations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "locations_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      login_attempts: {
        Row: {
          failures: number
          key: string
          locked_until: string | null
          updated_at: string
        }
        Insert: {
          failures?: number
          key: string
          locked_until?: string | null
          updated_at?: string
        }
        Update: {
          failures?: number
          key?: string
          locked_until?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      money_approvals: {
        Row: {
          amount: number
          company_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          invoice_id: string | null
          kind: string
          reason: string
          requested_by: string
          result_line_id: string | null
          result_payment_id: string | null
          status: string
          updated_at: string
          work_order_id: string
        }
        Insert: {
          amount: number
          company_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          invoice_id?: string | null
          kind: string
          reason: string
          requested_by: string
          result_line_id?: string | null
          result_payment_id?: string | null
          status?: string
          updated_at?: string
          work_order_id: string
        }
        Update: {
          amount?: number
          company_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          invoice_id?: string | null
          kind?: string
          reason?: string
          requested_by?: string
          result_line_id?: string | null
          result_payment_id?: string | null
          status?: string
          updated_at?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "money_approvals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "money_approvals_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "money_approvals_result_line_id_fkey"
            columns: ["result_line_id"]
            isOneToOne: false
            referencedRelation: "work_order_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "money_approvals_result_payment_id_fkey"
            columns: ["result_payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "money_approvals_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_changes: {
        Row: {
          actor: string | null
          before_date: string | null
          before_end: string | null
          before_recipients: string[]
          before_start: string | null
          company_id: string | null
          transaction_id: number
          work_order_id: string
        }
        Insert: {
          actor?: string | null
          before_date?: string | null
          before_end?: string | null
          before_recipients: string[]
          before_start?: string | null
          company_id?: string | null
          transaction_id: number
          work_order_id: string
        }
        Update: {
          actor?: string | null
          before_date?: string | null
          before_end?: string | null
          before_recipients?: string[]
          before_start?: string | null
          company_id?: string | null
          transaction_id?: number
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_changes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          company_id: string
          created_at: string
          id: string
          message: string
          payload: Json
          read_at: string | null
          recipient_employee_id: string
          recipient_user_id: string
          type: string
          work_order_id: string | null
        }
        Insert: {
          company_id?: string
          created_at?: string
          id?: string
          message: string
          payload?: Json
          read_at?: string | null
          recipient_employee_id: string
          recipient_user_id: string
          type: string
          work_order_id?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          message?: string
          payload?: Json
          read_at?: string | null
          recipient_employee_id?: string
          recipient_user_id?: string
          type?: string
          work_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_references: {
        Row: {
          company_id: string
          created_at: string
          id: string
          name: string
          sort: number
        }
        Insert: {
          company_id?: string
          created_at?: string
          id?: string
          name: string
          sort?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "payment_references_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          applied_by: string | null
          company_id: string
          created_at: string
          id: string
          ref_number: string | null
          reference_id: string | null
          work_order_id: string
        }
        Insert: {
          amount: number
          applied_by?: string | null
          company_id?: string
          created_at?: string
          id?: string
          ref_number?: string | null
          reference_id?: string | null
          work_order_id: string
        }
        Update: {
          amount?: number
          applied_by?: string | null
          company_id?: string
          created_at?: string
          id?: string
          ref_number?: string | null
          reference_id?: string | null
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_reference_id_fkey"
            columns: ["reference_id"]
            isOneToOne: false
            referencedRelation: "payment_references"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_audit_log: {
        Row: {
          action: string
          actor: string | null
          company_id: string | null
          created_at: string
          details: Json
          id: string
        }
        Insert: {
          action: string
          actor?: string | null
          company_id?: string | null
          created_at?: string
          details?: Json
          id?: string
        }
        Update: {
          action?: string
          actor?: string | null
          company_id?: string | null
          created_at?: string
          details?: Json
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_audit_log_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_sessions: {
        Row: {
          company_id: string
          ended_at: string | null
          expires_at: string
          id: string
          reason: string | null
          started_at: string
          user_id: string
        }
        Insert: {
          company_id: string
          ended_at?: string | null
          expires_at?: string
          id?: string
          reason?: string | null
          started_at?: string
          user_id: string
        }
        Update: {
          company_id?: string
          ended_at?: string | null
          expires_at?: string
          id?: string
          reason?: string | null
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_sessions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      price_book_items: {
        Row: {
          active: boolean
          category: Database["public"]["Enums"]["pb_category"]
          company_id: string
          cost: number
          created_at: string
          description: string | null
          id: string
          is_demo: boolean
          name: string
          on_hand: number
          part_number: string | null
          price: number
          taxable: boolean
          tier_prices: number[] | null
          unit: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          category: Database["public"]["Enums"]["pb_category"]
          company_id?: string
          cost?: number
          created_at?: string
          description?: string | null
          id?: string
          is_demo?: boolean
          name: string
          on_hand?: number
          part_number?: string | null
          price?: number
          taxable?: boolean
          tier_prices?: number[] | null
          unit?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          category?: Database["public"]["Enums"]["pb_category"]
          company_id?: string
          cost?: number
          created_at?: string
          description?: string | null
          id?: string
          is_demo?: boolean
          name?: string
          on_hand?: number
          part_number?: string | null
          price?: number
          taxable?: boolean
          tier_prices?: number[] | null
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_book_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      price_level_prices: {
        Row: {
          company_id: string
          item_id: string
          level_id: string
          price: number
        }
        Insert: {
          company_id?: string
          item_id: string
          level_id: string
          price: number
        }
        Update: {
          company_id?: string
          item_id?: string
          level_id?: string
          price?: number
        }
        Relationships: [
          {
            foreignKeyName: "price_level_prices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_level_prices_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "price_book_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_level_prices_level_id_fkey"
            columns: ["level_id"]
            isOneToOne: false
            referencedRelation: "price_levels"
            referencedColumns: ["id"]
          },
        ]
      }
      price_levels: {
        Row: {
          company_id: string
          created_at: string
          id: string
          is_default: boolean
          is_demo: boolean
          name: string
          sort: number
        }
        Insert: {
          company_id?: string
          created_at?: string
          id?: string
          is_default?: boolean
          is_demo?: boolean
          name: string
          sort?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          is_default?: boolean
          is_demo?: boolean
          name?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "price_levels_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          company_id: string | null
          created_at: string
          deactivated_at: string | null
          email: string | null
          full_name: string | null
          id: string
          updated_at: string
          username: string | null
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          deactivated_at?: string | null
          email?: string | null
          full_name?: string | null
          id: string
          updated_at?: string
          username?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          deactivated_at?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          updated_at?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      project_managers: {
        Row: {
          company_id: string
          created_at: string
          email: string | null
          id: string
          name: string
          phone: string | null
          sort: number
        }
        Insert: {
          company_id?: string
          created_at?: string
          email?: string | null
          id?: string
          name: string
          phone?: string | null
          sort?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          phone?: string | null
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "project_managers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          allowed: boolean
          company_id: string | null
          group_key: string
          permission: string
          updated_at: string
        }
        Insert: {
          allowed?: boolean
          company_id?: string | null
          group_key: string
          permission: string
          updated_at?: string
        }
        Update: {
          allowed?: boolean
          company_id?: string | null
          group_key?: string
          permission?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_stops: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          checklist: Json
          company_id: string
          created_at: string
          created_by: string
          duration_min: number
          employee_id: string
          id: string
          notes: string | null
          ride_along_employee_id: string | null
          scheduled_start: string
          stop_date: string
          type: string
          updated_at: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          checklist?: Json
          company_id?: string
          created_at?: string
          created_by: string
          duration_min: number
          employee_id: string
          id?: string
          notes?: string | null
          ride_along_employee_id?: string | null
          scheduled_start: string
          stop_date: string
          type: string
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          checklist?: Json
          company_id?: string
          created_at?: string
          created_by?: string
          duration_min?: number
          employee_id?: string
          id?: string
          notes?: string | null
          ride_along_employee_id?: string | null
          scheduled_start?: string
          stop_date?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_stops_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_stops_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_stops_ride_along_employee_id_fkey"
            columns: ["ride_along_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      status_codes: {
        Row: {
          code: string
          color: string
          company_id: string
          created_at: string
          id: string
          label: string
          maps_to: Database["public"]["Enums"]["wo_status"]
          sort: number
        }
        Insert: {
          code: string
          color?: string
          company_id?: string
          created_at?: string
          id?: string
          label: string
          maps_to?: Database["public"]["Enums"]["wo_status"]
          sort?: number
        }
        Update: {
          code?: string
          color?: string
          company_id?: string
          created_at?: string
          id?: string
          label?: string
          maps_to?: Database["public"]["Enums"]["wo_status"]
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "status_codes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      summaries: {
        Row: {
          company_id: string
          created_at: string
          id: string
          name: string
          sort: number
        }
        Insert: {
          company_id?: string
          created_at?: string
          id?: string
          name: string
          sort?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "summaries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_codes: {
        Row: {
          code: string
          company_id: string
          created_at: string
          id: string
          name: string
          tax1_rate: number
          tax2_rate: number
          tax3_rate: number
        }
        Insert: {
          code: string
          company_id?: string
          created_at?: string
          id?: string
          name: string
          tax1_rate?: number
          tax2_rate?: number
          tax3_rate?: number
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          tax1_rate?: number
          tax2_rate?: number
          tax3_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "tax_codes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      time_clock_entries: {
        Row: {
          company_id: string
          created_at: string
          employee_id: string | null
          ended_at: string | null
          id: string
          kind: string
          started_at: string
          user_id: string
        }
        Insert: {
          company_id?: string
          created_at?: string
          employee_id?: string | null
          ended_at?: string | null
          id?: string
          kind?: string
          started_at?: string
          user_id?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          employee_id?: string | null
          ended_at?: string | null
          id?: string
          kind?: string
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_clock_entries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_clock_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      time_entries: {
        Row: {
          clock_in: string
          clock_out: string | null
          company_id: string
          created_at: string
          employee_id: string | null
          id: string
          kind: string
          user_id: string | null
          work_order_id: string
        }
        Insert: {
          clock_in?: string
          clock_out?: string | null
          company_id?: string
          created_at?: string
          employee_id?: string | null
          id?: string
          kind?: string
          user_id?: string | null
          work_order_id: string
        }
        Update: {
          clock_in?: string
          clock_out?: string | null
          company_id?: string
          created_at?: string
          employee_id?: string | null
          id?: string
          kind?: string
          user_id?: string | null
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_entries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      udf_definitions: {
        Row: {
          active: boolean
          company_id: string
          created_at: string
          entity: string
          field_type: string
          id: string
          key: string
          label: string
          options: string[]
          sort: number
        }
        Insert: {
          active?: boolean
          company_id?: string
          created_at?: string
          entity: string
          field_type?: string
          id?: string
          key: string
          label: string
          options?: string[]
          sort?: number
        }
        Update: {
          active?: boolean
          company_id?: string
          created_at?: string
          entity?: string
          field_type?: string
          id?: string
          key?: string
          label?: string
          options?: string[]
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "udf_definitions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      user_permission_overrides: {
        Row: {
          allowed: boolean
          company_id: string
          permission: string
          updated_at: string
          user_id: string
        }
        Insert: {
          allowed: boolean
          company_id?: string
          permission: string
          updated_at?: string
          user_id: string
        }
        Update: {
          allowed?: boolean
          company_id?: string
          permission?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_permission_overrides_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          board_techs: string[]
          default_board_view: string
          density: string
          high_contrast: boolean
          readable_font: boolean
          reduce_motion: boolean
          text_size: string
          theme: string
          updated_at: string
          user_id: string
        }
        Insert: {
          board_techs?: string[]
          default_board_view?: string
          density?: string
          high_contrast?: boolean
          readable_font?: boolean
          reduce_motion?: boolean
          text_size?: string
          theme?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          board_techs?: string[]
          default_board_view?: string
          density?: string
          high_contrast?: boolean
          readable_font?: boolean
          reduce_motion?: boolean
          text_size?: string
          theme?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          company_id: string
          created_at: string
          id: string
          preset: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          company_id?: string
          created_at?: string
          id?: string
          preset?: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          preset?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      user_technician_colors: {
        Row: {
          color_token: string
          employee_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          color_token: string
          employee_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          color_token?: string
          employee_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_technician_colors_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      work_order_activity: {
        Row: {
          actor: string | null
          company_id: string
          created_at: string
          id: string
          kind: string
          message: string
          work_order_id: string
        }
        Insert: {
          actor?: string | null
          company_id?: string
          created_at?: string
          id?: string
          kind?: string
          message: string
          work_order_id: string
        }
        Update: {
          actor?: string | null
          company_id?: string
          created_at?: string
          id?: string
          kind?: string
          message?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_order_activity_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_activity_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      work_order_assignments: {
        Row: {
          company_id: string
          created_at: string
          employee_id: string
          id: string
          is_lead: boolean
          labor_type_id: string | null
          role_id: string | null
          slot: number | null
          work_order_id: string
        }
        Insert: {
          company_id?: string
          created_at?: string
          employee_id: string
          id?: string
          is_lead?: boolean
          labor_type_id?: string | null
          role_id?: string | null
          slot?: number | null
          work_order_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          employee_id?: string
          id?: string
          is_lead?: boolean
          labor_type_id?: string | null
          role_id?: string | null
          slot?: number | null
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_order_assignments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_assignments_labor_type_id_fkey"
            columns: ["labor_type_id"]
            isOneToOne: false
            referencedRelation: "labor_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_assignments_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "assistant_roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_assignments_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      work_order_equipment: {
        Row: {
          company_id: string
          created_at: string
          equipment_id: string
          work_order_id: string
        }
        Insert: {
          company_id?: string
          created_at?: string
          equipment_id: string
          work_order_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          equipment_id?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_order_equipment_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_equipment_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_equipment_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      work_order_line_items: {
        Row: {
          added_by: string | null
          company_id: string
          created_at: string
          description: string
          do_not_print: boolean
          equipment_id: string | null
          id: string
          inventory_location_id: string | null
          item_type: string | null
          line_type: Database["public"]["Enums"]["line_type"]
          model_number: string | null
          notes: string | null
          price_book_item_id: string | null
          qty: number
          serial_number: string | null
          tax1: boolean
          tax2: boolean
          tax3: boolean
          taxable: boolean
          tier: number | null
          unit_cost: number
          unit_price: number
          updated_at: string
          work_order_id: string
        }
        Insert: {
          added_by?: string | null
          company_id?: string
          created_at?: string
          description: string
          do_not_print?: boolean
          equipment_id?: string | null
          id?: string
          inventory_location_id?: string | null
          item_type?: string | null
          line_type?: Database["public"]["Enums"]["line_type"]
          model_number?: string | null
          notes?: string | null
          price_book_item_id?: string | null
          qty?: number
          serial_number?: string | null
          tax1?: boolean
          tax2?: boolean
          tax3?: boolean
          taxable?: boolean
          tier?: number | null
          unit_cost?: number
          unit_price?: number
          updated_at?: string
          work_order_id: string
        }
        Update: {
          added_by?: string | null
          company_id?: string
          created_at?: string
          description?: string
          do_not_print?: boolean
          equipment_id?: string | null
          id?: string
          inventory_location_id?: string | null
          item_type?: string | null
          line_type?: Database["public"]["Enums"]["line_type"]
          model_number?: string | null
          notes?: string | null
          price_book_item_id?: string | null
          qty?: number
          serial_number?: string | null
          tax1?: boolean
          tax2?: boolean
          tax3?: boolean
          taxable?: boolean
          tier?: number | null
          unit_cost?: number
          unit_price?: number
          updated_at?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_order_line_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_line_items_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_line_items_inventory_location_id_fkey"
            columns: ["inventory_location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_line_items_price_book_item_id_fkey"
            columns: ["price_book_item_id"]
            isOneToOne: false
            referencedRelation: "price_book_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_line_items_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      work_order_photos: {
        Row: {
          caption: string | null
          company_id: string
          created_at: string
          equipment_id: string | null
          id: string
          storage_path: string
          taken_by: string | null
          work_order_id: string
        }
        Insert: {
          caption?: string | null
          company_id?: string
          created_at?: string
          equipment_id?: string | null
          id?: string
          storage_path: string
          taken_by?: string | null
          work_order_id: string
        }
        Update: {
          caption?: string | null
          company_id?: string
          created_at?: string
          equipment_id?: string | null
          id?: string
          storage_path?: string
          taken_by?: string | null
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_order_photos_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_photos_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_photos_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      work_orders: {
        Row: {
          actual_end: string | null
          actual_start: string | null
          ai_summary: string | null
          ai_summary_attempted_at: string | null
          ai_summary_manual: boolean
          ai_summary_source_hash: string | null
          ai_summary_updated_at: string | null
          check_in_accuracy: number | null
          check_in_lat: number | null
          check_in_lng: number | null
          checklist: Json
          company_id: string
          completed_at: string | null
          completion_notes: string | null
          created_at: string
          created_by: string | null
          custom: Json
          customer_id: string
          description: string | null
          doc_type: string
          duration_min: number
          id: string
          is_demo: boolean
          job_group_id: string | null
          job_number: number
          legacy_id: string | null
          location_id: string
          number: string | null
          office_notes: string | null
          po_number: string | null
          price_level_id: string | null
          priority: Database["public"]["Enums"]["wo_priority"]
          project_manager_id: string | null
          scheduled_date: string | null
          scheduled_end: string | null
          scheduled_start: string | null
          signature_path: string | null
          signed_at: string | null
          signed_by: string | null
          sort_order: number
          status: Database["public"]["Enums"]["wo_status"]
          status_code_id: string | null
          summary_id: string | null
          tech_instructions: string | null
          title: string | null
          updated_at: string
        }
        Insert: {
          actual_end?: string | null
          actual_start?: string | null
          ai_summary?: string | null
          ai_summary_attempted_at?: string | null
          ai_summary_manual?: boolean
          ai_summary_source_hash?: string | null
          ai_summary_updated_at?: string | null
          check_in_accuracy?: number | null
          check_in_lat?: number | null
          check_in_lng?: number | null
          checklist?: Json
          company_id?: string
          completed_at?: string | null
          completion_notes?: string | null
          created_at?: string
          created_by?: string | null
          custom?: Json
          customer_id: string
          description?: string | null
          doc_type?: string
          duration_min?: number
          id?: string
          is_demo?: boolean
          job_group_id?: string | null
          job_number?: number
          legacy_id?: string | null
          location_id: string
          number?: string | null
          office_notes?: string | null
          po_number?: string | null
          price_level_id?: string | null
          priority?: Database["public"]["Enums"]["wo_priority"]
          project_manager_id?: string | null
          scheduled_date?: string | null
          scheduled_end?: string | null
          scheduled_start?: string | null
          signature_path?: string | null
          signed_at?: string | null
          signed_by?: string | null
          sort_order?: number
          status?: Database["public"]["Enums"]["wo_status"]
          status_code_id?: string | null
          summary_id?: string | null
          tech_instructions?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          actual_end?: string | null
          actual_start?: string | null
          ai_summary?: string | null
          ai_summary_attempted_at?: string | null
          ai_summary_manual?: boolean
          ai_summary_source_hash?: string | null
          ai_summary_updated_at?: string | null
          check_in_accuracy?: number | null
          check_in_lat?: number | null
          check_in_lng?: number | null
          checklist?: Json
          company_id?: string
          completed_at?: string | null
          completion_notes?: string | null
          created_at?: string
          created_by?: string | null
          custom?: Json
          customer_id?: string
          description?: string | null
          doc_type?: string
          duration_min?: number
          id?: string
          is_demo?: boolean
          job_group_id?: string | null
          job_number?: number
          legacy_id?: string | null
          location_id?: string
          number?: string | null
          office_notes?: string | null
          po_number?: string | null
          price_level_id?: string | null
          priority?: Database["public"]["Enums"]["wo_priority"]
          project_manager_id?: string | null
          scheduled_date?: string | null
          scheduled_end?: string | null
          scheduled_start?: string | null
          signature_path?: string | null
          signed_at?: string | null
          signed_by?: string | null
          sort_order?: number
          status?: Database["public"]["Enums"]["wo_status"]
          status_code_id?: string | null
          summary_id?: string | null
          tech_instructions?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_orders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_job_group_id_fkey"
            columns: ["job_group_id"]
            isOneToOne: false
            referencedRelation: "job_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_price_level_id_fkey"
            columns: ["price_level_id"]
            isOneToOne: false
            referencedRelation: "price_levels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_project_manager_id_fkey"
            columns: ["project_manager_id"]
            isOneToOne: false
            referencedRelation: "project_managers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_status_code_id_fkey"
            columns: ["status_code_id"]
            isOneToOne: false
            referencedRelation: "status_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_summary_id_fkey"
            columns: ["summary_id"]
            isOneToOne: false
            referencedRelation: "summaries"
            referencedColumns: ["id"]
          },
        ]
      }
      worker_compensation: {
        Row: {
          base_rate: number
          company_id: string
          created_at: string
          created_by: string | null
          effective_date: string
          id: string
          pay_notes: string | null
          pay_type: Database["public"]["Enums"]["pay_type"]
          reason: string
          worker_id: string
        }
        Insert: {
          base_rate: number
          company_id: string
          created_at?: string
          created_by?: string | null
          effective_date: string
          id?: string
          pay_notes?: string | null
          pay_type: Database["public"]["Enums"]["pay_type"]
          reason: string
          worker_id: string
        }
        Update: {
          base_rate?: number
          company_id?: string
          created_at?: string
          created_by?: string | null
          effective_date?: string
          id?: string
          pay_notes?: string | null
          pay_type?: Database["public"]["Enums"]["pay_type"]
          reason?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_compensation_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "worker_compensation_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id"]
          },
        ]
      }
      workers: {
        Row: {
          archived_at: string | null
          company_id: string
          created_at: string
          email: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          employee_id: string | null
          full_name: string
          hire_date: string | null
          home_shop: string | null
          id: string
          is_demo: boolean
          payroll_ref: string | null
          phone: string | null
          status: Database["public"]["Enums"]["worker_status"]
          supervisor_id: string | null
          termination_date: string | null
          trades: string[]
          updated_at: string
          user_id: string | null
          worker_type: Database["public"]["Enums"]["worker_type"]
        }
        Insert: {
          archived_at?: string | null
          company_id?: string
          created_at?: string
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          employee_id?: string | null
          full_name: string
          hire_date?: string | null
          home_shop?: string | null
          id?: string
          is_demo?: boolean
          payroll_ref?: string | null
          phone?: string | null
          status?: Database["public"]["Enums"]["worker_status"]
          supervisor_id?: string | null
          termination_date?: string | null
          trades?: string[]
          updated_at?: string
          user_id?: string | null
          worker_type?: Database["public"]["Enums"]["worker_type"]
        }
        Update: {
          archived_at?: string | null
          company_id?: string
          created_at?: string
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          employee_id?: string | null
          full_name?: string
          hire_date?: string | null
          home_shop?: string | null
          id?: string
          is_demo?: boolean
          payroll_ref?: string | null
          phone?: string | null
          status?: Database["public"]["Enums"]["worker_status"]
          supervisor_id?: string | null
          termination_date?: string | null
          trades?: string[]
          updated_at?: string
          user_id?: string | null
          worker_type?: Database["public"]["Enums"]["worker_type"]
        }
        Relationships: [
          {
            foreignKeyName: "workers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workers_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workers_supervisor_id_fkey"
            columns: ["supervisor_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      acknowledge_shop_stop: {
        Args: { _stop: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          checklist: Json
          company_id: string
          created_at: string
          created_by: string
          duration_min: number
          employee_id: string
          id: string
          notes: string | null
          ride_along_employee_id: string | null
          scheduled_start: string
          stop_date: string
          type: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "shop_stops"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      acting_company: { Args: { _user_id: string }; Returns: string }
      acting_expires_at: { Args: never; Returns: string }
      can_access_media: { Args: { _name: string }; Returns: boolean }
      can_manage_user: { Args: { _target: string }; Returns: boolean }
      can_see_customer: { Args: { _c: string }; Returns: boolean }
      can_see_location: { Args: { _loc: string }; Returns: boolean }
      can_see_wo: { Args: { _wo: string }; Returns: boolean }
      clear_demo_data: { Args: never; Returns: undefined }
      company_by_slug: {
        Args: { _slug: string }
        Returns: {
          id: string
          name: string
        }[]
      }
      company_member_ids: { Args: { _company: string }; Returns: string[] }
      current_company_id: { Args: never; Returns: string }
      current_employee_id: { Args: never; Returns: string }
      decide_money_approval: {
        Args: { _approve: boolean; _id: string; _note?: string }
        Returns: {
          amount: number
          company_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          invoice_id: string | null
          kind: string
          reason: string
          requested_by: string
          result_line_id: string | null
          result_payment_id: string | null
          status: string
          updated_at: string
          work_order_id: string
        }
        SetofOptions: {
          from: "*"
          to: "money_approvals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_shop_stop: {
        Args: { _date: string; _employee: string }
        Returns: boolean
      }
      delete_work_order: { Args: { _wo: string }; Returns: undefined }
      dispatch_apply: { Args: { _items: Json }; Returns: undefined }
      duplicate_work_order: { Args: { _wo: string }; Returns: string }
      employee_login_email: {
        Args: { _code: string; _company: string }
        Returns: string
      }
      get_worker_compensation: {
        Args: { _worker: string }
        Returns: {
          base_rate: number
          company_id: string
          created_at: string
          created_by: string | null
          effective_date: string
          id: string
          pay_notes: string | null
          pay_type: Database["public"]["Enums"]["pay_type"]
          reason: string
          worker_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "worker_compensation"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      has_any_role: { Args: { _user_id: string }; Returns: boolean }
      has_permission: {
        Args: { _permission: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      inv_apply: {
        Args: {
          _change: number
          _company: string
          _item: string
          _location: string
          _note: string
          _reason: string
          _wo: string
        }
        Returns: number
      }
      inv_check_refs: {
        Args: { _cid: string; _item: string; _location: string }
        Returns: undefined
      }
      inv_require_manager: { Args: never; Returns: string }
      inventory_adjust: {
        Args: {
          _change: number
          _item: string
          _location: string
          _note: string
        }
        Returns: number
      }
      inventory_count: { Args: { _note: string; _rows: Json }; Returns: number }
      inventory_set_min: {
        Args: { _item: string; _location: string; _min: number }
        Returns: undefined
      }
      inventory_transfer: {
        Args: {
          _from: string
          _item: string
          _note: string
          _qty: number
          _to: string
        }
        Returns: undefined
      }
      is_platform_admin: { Args: { _user_id?: string }; Returns: boolean }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      job_notification_recipients: { Args: { _wo: string }; Returns: string[] }
      log_own_password_change: { Args: never; Returns: undefined }
      login_attempt_fail: {
        Args: { _key: string; _limit: number; _lock_minutes: number }
        Returns: boolean
      }
      login_context: { Args: never; Returns: Json }
      mfa_ok: { Args: never; Returns: boolean }
      parts_catalog: {
        Args: never
        Returns: {
          active: boolean
          category: Database["public"]["Enums"]["pb_category"]
          cost: number
          description: string
          id: string
          is_demo: boolean
          name: string
          on_hand: number
          part_number: string
          price: number
          taxable: boolean
          unit: string
        }[]
      }
      platform_activity: {
        Args: { _limit?: number }
        Returns: {
          action: string
          actor: string
          actor_name: string
          company_id: string
          company_name: string
          created_at: string
          details: Json
          entity: string
          source: string
        }[]
      }
      platform_activity_filters: { Args: never; Returns: Json }
      platform_activity_page: {
        Args: {
          _action?: string
          _actor?: string
          _company?: string
          _from?: string
          _page?: number
          _to?: string
        }
        Returns: {
          action: string
          actor: string
          actor_name: string
          company_id: string
          company_name: string
          created_at: string
          details: Json
          entity: string
          n: number
          source: string
          total: number
        }[]
      }
      platform_companies: {
        Args: never
        Returns: {
          created_at: string
          id: string
          is_demo: boolean
          last_activity: string
          name: string
          open_invites: number
          plan: string
          slug: string
          status: string
          user_count: number
          wo_count: number
        }[]
      }
      platform_company_users: {
        Args: { _company: string }
        Returns: {
          email: string
          full_name: string
          invited_at: string
          last_sign_in_at: string
          pending: boolean
          preset: string
          role: string
          user_id: string
        }[]
      }
      platform_create_company: { Args: { _name: string }; Returns: string }
      platform_discard_company: { Args: { _id: string }; Returns: undefined }
      platform_enter: {
        Args: { _company: string; _reason: string }
        Returns: undefined
      }
      platform_exit: { Args: never; Returns: undefined }
      platform_overview: { Args: never; Returns: Json }
      platform_set_status: {
        Args: { _company: string; _reason: string; _status: string }
        Returns: undefined
      }
      platform_update_company: {
        Args: { _company: string; _name: string; _plan: string; _slug: string }
        Returns: undefined
      }
      process_document: {
        Args: { _type: string; _wo: string }
        Returns: undefined
      }
      request_money_approval: {
        Args: {
          _amount: number
          _invoice?: string
          _kind: string
          _reason: string
          _wo: string
        }
        Returns: {
          amount: number
          company_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          invoice_id: string | null
          kind: string
          reason: string
          requested_by: string
          result_line_id: string | null
          result_payment_id: string | null
          status: string
          updated_at: string
          work_order_id: string
        }
        SetofOptions: {
          from: "*"
          to: "money_approvals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      require_aal2: { Args: never; Returns: undefined }
      save_worker: {
        Args: { _changes: Json; _reason?: string; _worker: string }
        Returns: {
          archived_at: string | null
          company_id: string
          created_at: string
          email: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          employee_id: string | null
          full_name: string
          hire_date: string | null
          home_shop: string | null
          id: string
          is_demo: boolean
          payroll_ref: string | null
          phone: string | null
          status: Database["public"]["Enums"]["worker_status"]
          supervisor_id: string | null
          termination_date: string | null
          trades: string[]
          updated_at: string
          user_id: string | null
          worker_type: Database["public"]["Enums"]["worker_type"]
        }
        SetofOptions: {
          from: "*"
          to: "workers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      seed_sample_workers: { Args: never; Returns: number }
      service_ensure_worker: {
        Args: {
          _actor: string
          _company: string
          _email: string
          _name: string
          _type: Database["public"]["Enums"]["worker_type"]
          _user: string
        }
        Returns: string
      }
      service_history: {
        Args: { _equipment?: string; _location?: string }
        Returns: {
          completed_at: string
          completion_notes: string
          description: string
          job_group: string
          number: string
          parts: string
          photo_count: number
          scheduled_date: string
          status: Database["public"]["Enums"]["wo_status"]
          techs: string
          work_order_id: string
        }[]
      }
      service_promote_worker_to_tech: {
        Args: { _actor: string; _company: string; _user: string }
        Returns: undefined
      }
      set_job_assistant: {
        Args: {
          _employee?: string
          _expected_updated_at?: string
          _slot: number
          _wo: string
        }
        Returns: undefined
      }
      set_worker_compensation: {
        Args: {
          _base_rate: number
          _effective_date: string
          _pay_notes?: string
          _pay_type: Database["public"]["Enums"]["pay_type"]
          _reason: string
          _worker: string
        }
        Returns: {
          base_rate: number
          company_id: string
          created_at: string
          created_by: string | null
          effective_date: string
          id: string
          pay_notes: string | null
          pay_type: Database["public"]["Enums"]["pay_type"]
          reason: string
          worker_id: string
        }
        SetofOptions: {
          from: "*"
          to: "worker_compensation"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      signup_open: { Args: never; Returns: boolean }
      site_history: {
        Args: { _location: string; _since?: string }
        Returns: {
          checklist: Json
          completion_notes: string
          customer_number: number
          description: string
          doc_type: string
          due_date: string
          inv_amt: number
          inv_date: string
          job_date: string
          job_number: number
          line_count: number
          paid: number
          status: Database["public"]["Enums"]["wo_status"]
          techs: string
          work_order_id: string
        }[]
      }
      staff_save_punch: {
        Args: {
          _employee?: string
          _end?: string
          _entry?: string
          _kind?: string
          _reason?: string
          _start?: string
          _user?: string
        }
        Returns: {
          company_id: string
          created_at: string
          employee_id: string | null
          ended_at: string | null
          id: string
          kind: string
          started_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "time_clock_entries"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      suggest_equipment_category: {
        Args: { _text: string }
        Returns: Database["public"]["Enums"]["equipment_category"]
      }
      tech_can_see_wo: { Args: { _wo: string }; Returns: boolean }
      tech_job_action: {
        Args: { _action: string; _position?: Json; _wo: string }
        Returns: undefined
      }
      upsert_shop_stop: {
        Args: {
          _checklist?: Json
          _date: string
          _duration: number
          _employee: string
          _notes?: string
          _ride_along?: string
          _start: string
          _type: string
        }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          checklist: Json
          company_id: string
          created_at: string
          created_by: string
          duration_min: number
          employee_id: string
          id: string
          notes: string | null
          ride_along_employee_id: string | null
          scheduled_start: string
          stop_date: string
          type: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "shop_stops"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      user_company: { Args: { _user_id: string }; Returns: string }
      user_group: { Args: { _user_id: string }; Returns: string }
      write_audit: {
        Args: {
          _action: string
          _details: Json
          _entity: string
          _entity_id: string
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "owner" | "admin" | "office" | "technician"
      equipment_category: "hvac" | "exhaust" | "refrigeration" | "hot_side"
      line_type: "labor" | "material" | "service_call" | "other"
      pay_type: "hourly" | "flat_rate" | "salary" | "blended"
      pb_category: "labor" | "service_call" | "material" | "motor" | "other"
      wo_priority: "low" | "normal" | "high" | "emergency"
      wo_status:
        | "unscheduled"
        | "scheduled"
        | "dispatched"
        | "en_route"
        | "in_progress"
        | "on_hold"
        | "completed"
        | "invoiced"
        | "cancelled"
      worker_status: "active" | "onboarding" | "on_leave" | "inactive"
      worker_type:
        | "w2_technician"
        | "apprentice_helper"
        | "sub_1099"
        | "dispatch_office"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["owner", "admin", "office", "technician"],
      equipment_category: ["hvac", "exhaust", "refrigeration", "hot_side"],
      line_type: ["labor", "material", "service_call", "other"],
      pay_type: ["hourly", "flat_rate", "salary", "blended"],
      pb_category: ["labor", "service_call", "material", "motor", "other"],
      wo_priority: ["low", "normal", "high", "emergency"],
      wo_status: [
        "unscheduled",
        "scheduled",
        "dispatched",
        "en_route",
        "in_progress",
        "on_hold",
        "completed",
        "invoiced",
        "cancelled",
      ],
      worker_status: ["active", "onboarding", "on_leave", "inactive"],
      worker_type: [
        "w2_technician",
        "apprentice_helper",
        "sub_1099",
        "dispatch_office",
      ],
    },
  },
} as const
