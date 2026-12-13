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
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          entity: string | null
          entity_id: string | null
          id: string
          organization_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity?: string | null
          entity_id?: string | null
          id?: string
          organization_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity?: string | null
          entity_id?: string | null
          id?: string
          organization_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          address: string | null
          created_at: string
          deleted_at: string | null
          email: string | null
          id: string
          name: string
          notes: string | null
          organization_id: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          organization_id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          organization_id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clients_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_submissions: {
        Row: {
          company: string | null
          created_at: string
          email: string
          id: string
          message: string
          name: string
          notified_at: string | null
        }
        ComputedFields: never
        Insert: {
          company?: string | null
          created_at?: string
          email: string
          id?: string
          message: string
          name: string
          notified_at?: string | null
        }
        Update: {
          company?: string | null
          created_at?: string
          email?: string
          id?: string
          message?: string
          name?: string
          notified_at?: string | null
        }
        Relationships: []
      }
      hardware: {
        Row: {
          category: string
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          organization_id: string | null
          sku: string | null
          supplier_id: string | null
          unit: string
          unit_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          name: string
          organization_id?: string | null
          sku?: string | null
          supplier_id?: string | null
          unit?: string
          unit_price?: number
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          organization_id?: string | null
          sku?: string | null
          supplier_id?: string | null
          unit?: string
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hardware_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hardware_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      hardware_parts: {
        Row: {
          created_at: string
          hardware_id: string
          id: string
          organization_id: string | null
          part_id: string
          quantity: number
          sort: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hardware_id: string
          id?: string
          organization_id?: string | null
          part_id: string
          quantity?: number
          sort?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          hardware_id?: string
          id?: string
          organization_id?: string | null
          part_id?: string
          quantity?: number
          sort?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hardware_parts_hardware_id_fkey"
            columns: ["hardware_id"]
            isOneToOne: false
            referencedRelation: "hardware"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hardware_parts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hardware_parts_part_id_fkey"
            columns: ["part_id"]
            isOneToOne: false
            referencedRelation: "hardware"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          organization_id: string
          revoked_at: string | null
          role: Database["public"]["Enums"]["app_role"]
          token_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by: string
          organization_id: string
          revoked_at?: string | null
          role: Database["public"]["Enums"]["app_role"]
          token_hash: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          organization_id?: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      labor_operations: {
        Row: {
          created_at: string
          deleted_at: string | null
          hourly_rate: number
          id: string
          name: string
          organization_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          hourly_rate?: number
          id?: string
          name: string
          organization_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          hourly_rate?: number
          id?: string
          name?: string
          organization_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "labor_operations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      library_categories: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string | null
          slug: string
          sort: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          organization_id?: string | null
          slug: string
          sort?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string | null
          slug?: string
          sort?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_categories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      library_collections: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          organization_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          organization_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          organization_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_collections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      library_item_components: {
        Row: {
          created_at: string
          hardware_id: string | null
          id: string
          item_id: string
          kind: string
          label: string
          labor_operation_id: string | null
          material_id: string | null
          material_slot: string | null
          organization_id: string | null
          quantity_formula: string
          sort: number
          unit_cost: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hardware_id?: string | null
          id?: string
          item_id: string
          kind: string
          label: string
          labor_operation_id?: string | null
          material_id?: string | null
          material_slot?: string | null
          organization_id?: string | null
          quantity_formula?: string
          sort?: number
          unit_cost?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          hardware_id?: string | null
          id?: string
          item_id?: string
          kind?: string
          label?: string
          labor_operation_id?: string | null
          material_id?: string | null
          material_slot?: string | null
          organization_id?: string | null
          quantity_formula?: string
          sort?: number
          unit_cost?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_item_components_hardware_id_fkey"
            columns: ["hardware_id"]
            isOneToOne: false
            referencedRelation: "hardware"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_item_components_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "library_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_item_components_labor_operation_id_fkey"
            columns: ["labor_operation_id"]
            isOneToOne: false
            referencedRelation: "labor_operations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_item_components_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_item_components_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      library_items: {
        Row: {
          category_id: string | null
          collection_id: string | null
          config: Json | null
          created_at: string
          deleted_at: string | null
          depth_max: number
          depth_min: number
          depth_mm: number
          depth_step: number
          description: string | null
          door_count: number
          drawer_count: number
          glb_path: string | null
          height_max: number
          height_min: number
          height_mm: number
          height_step: number
          id: string
          image_path: string | null
          material_slots: NonNullable<Json>
          mount: string
          name: string
          organization_id: string | null
          shelf_count: number
          sku: string | null
          source_item_id: string | null
          tags: string[]
          updated_at: string
          version: number
          width_max: number
          width_min: number
          width_mm: number
          width_step: number
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          collection_id?: string | null
          config?: Json | null
          created_at?: string
          deleted_at?: string | null
          depth_max?: number
          depth_min?: number
          depth_mm?: number
          depth_step?: number
          description?: string | null
          door_count?: number
          drawer_count?: number
          glb_path?: string | null
          height_max?: number
          height_min?: number
          height_mm?: number
          height_step?: number
          id?: string
          image_path?: string | null
          material_slots?: NonNullable<Json>
          mount?: string
          name: string
          organization_id?: string | null
          shelf_count?: number
          sku?: string | null
          source_item_id?: string | null
          tags?: string[]
          updated_at?: string
          version?: number
          width_max?: number
          width_min?: number
          width_mm?: number
          width_step?: number
        }
        Update: {
          category_id?: string | null
          collection_id?: string | null
          config?: Json | null
          created_at?: string
          deleted_at?: string | null
          depth_max?: number
          depth_min?: number
          depth_mm?: number
          depth_step?: number
          description?: string | null
          door_count?: number
          drawer_count?: number
          glb_path?: string | null
          height_max?: number
          height_min?: number
          height_mm?: number
          height_step?: number
          id?: string
          image_path?: string | null
          material_slots?: NonNullable<Json>
          mount?: string
          name?: string
          organization_id?: string | null
          shelf_count?: number
          sku?: string | null
          source_item_id?: string | null
          tags?: string[]
          updated_at?: string
          version?: number
          width_max?: number
          width_min?: number
          width_mm?: number
          width_step?: number
        }
        Relationships: [
          {
            foreignKeyName: "library_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "library_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_items_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "library_collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_items_source_item_id_fkey"
            columns: ["source_item_id"]
            isOneToOne: false
            referencedRelation: "library_items"
            referencedColumns: ["id"]
          },
        ]
      }
      margin_rules: {
        Row: {
          category_id: string | null
          created_at: string
          id: string
          item_id: string | null
          markup_pct: number
          organization_id: string
          scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          created_at?: string
          id?: string
          item_id?: string | null
          markup_pct: number
          organization_id: string
          scope: string
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          created_at?: string
          id?: string
          item_id?: string | null
          markup_pct?: number
          organization_id?: string
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "margin_rules_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "library_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "margin_rules_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "library_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "margin_rules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      material_prices: {
        Row: {
          created_at: string
          id: string
          material_id: string
          organization_id: string | null
          price: number
          unit: string
          updated_at: string
          valid_from: string
          waste_pct: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          material_id: string
          organization_id?: string | null
          price?: number
          unit?: string
          updated_at?: string
          valid_from?: string
          waste_pct?: number
        }
        Update: {
          created_at?: string
          id?: string
          material_id?: string
          organization_id?: string | null
          price?: number
          unit?: string
          updated_at?: string
          valid_from?: string
          waste_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "material_prices_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: true
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_prices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      materials: {
        Row: {
          albedo_path: string | null
          code: string | null
          color: string
          created_at: string
          deleted_at: string | null
          has_grain: boolean
          id: string
          kind: string
          metalness: number
          name: string
          normal_path: string | null
          organization_id: string | null
          roughness: number
          roughness_path: string | null
          sheet_length_mm: number | null
          sheet_width_mm: number | null
          supplier_id: string | null
          texture_scale_mm: number
          thickness_mm: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          albedo_path?: string | null
          code?: string | null
          color?: string
          created_at?: string
          deleted_at?: string | null
          has_grain?: boolean
          id?: string
          kind?: string
          metalness?: number
          name: string
          normal_path?: string | null
          organization_id?: string | null
          roughness?: number
          roughness_path?: string | null
          sheet_length_mm?: number | null
          sheet_width_mm?: number | null
          supplier_id?: string | null
          texture_scale_mm?: number
          thickness_mm?: number | null
          updated_at?: string
        }
        Update: {
          albedo_path?: string | null
          code?: string | null
          color?: string
          created_at?: string
          deleted_at?: string | null
          has_grain?: boolean
          id?: string
          kind?: string
          metalness?: number
          name?: string
          normal_path?: string | null
          organization_id?: string | null
          roughness?: number
          roughness_path?: string | null
          sheet_length_mm?: number | null
          sheet_width_mm?: number | null
          supplier_id?: string | null
          texture_scale_mm?: number
          thickness_mm?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "materials_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materials_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          country: string
          created_at: string
          created_by: string
          currency: string
          default_language: string
          deleted_at: string | null
          document_language: string
          id: string
          logo_path: string | null
          name: string
          rounding_mode: string
          units: string
          updated_at: string
          vat_reduced_rate: number
          vat_standard_rate: number
        }
        ComputedFields: never
        Insert: {
          country?: string
          created_at?: string
          created_by: string
          currency?: string
          default_language?: string
          deleted_at?: string | null
          document_language?: string
          id?: string
          logo_path?: string | null
          name: string
          rounding_mode?: string
          units?: string
          updated_at?: string
          vat_reduced_rate?: number
          vat_standard_rate?: number
        }
        Update: {
          country?: string
          created_at?: string
          created_by?: string
          currency?: string
          default_language?: string
          deleted_at?: string | null
          document_language?: string
          id?: string
          logo_path?: string | null
          name?: string
          rounding_mode?: string
          units?: string
          updated_at?: string
          vat_reduced_rate?: number
          vat_standard_rate?: number
        }
        Relationships: []
      }
      permission_matrix: {
        Row: {
          allowed: boolean
          created_at: string
          id: string
          organization_id: string
          permission: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed?: boolean
          created_at?: string
          id?: string
          organization_id: string
          permission: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          allowed?: boolean
          created_at?: string
          id?: string
          organization_id?: string
          permission?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "permission_matrix_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      placed_items: {
        Row: {
          created_at: string
          depth_mm: number
          height_mm: number
          id: string
          library_item_id: string | null
          material_slots: NonNullable<Json>
          notes: string
          organization_id: string
          project_id: string
          quantity: number
          room_id: string
          rotation: number
          run_name: string
          snapshot: NonNullable<Json>
          updated_at: string
          width_mm: number
          x_mm: number
          y_mm: number
          z_mm: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          depth_mm: number
          height_mm: number
          id: string
          library_item_id?: string | null
          material_slots?: NonNullable<Json>
          notes?: string
          organization_id: string
          project_id: string
          quantity?: number
          room_id: string
          rotation?: number
          run_name?: string
          snapshot: NonNullable<Json>
          updated_at?: string
          width_mm: number
          x_mm: number
          y_mm: number
          z_mm?: number
        }
        Update: {
          created_at?: string
          depth_mm?: number
          height_mm?: number
          id?: string
          library_item_id?: string | null
          material_slots?: NonNullable<Json>
          notes?: string
          organization_id?: string
          project_id?: string
          quantity?: number
          room_id?: string
          rotation?: number
          run_name?: string
          snapshot?: NonNullable<Json>
          updated_at?: string
          width_mm?: number
          x_mm?: number
          y_mm?: number
          z_mm?: number
        }
        Relationships: [
          {
            foreignKeyName: "placed_items_library_item_id_fkey"
            columns: ["library_item_id"]
            isOneToOne: false
            referencedRelation: "library_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "placed_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "placed_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          full_name: string | null
          id: string
          locale: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          locale?: string
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          locale?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_versions: {
        Row: {
          created_at: string
          created_by: string
          id: string
          organization_id: string
          project_id: string
          scene: NonNullable<Json>
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          organization_id: string
          project_id: string
          scene: NonNullable<Json>
          updated_at?: string
          version: number
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          organization_id?: string
          project_id?: string
          scene?: NonNullable<Json>
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "project_versions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_versions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          address: string
          client_id: string | null
          created_at: string
          created_by: string
          deleted_at: string | null
          id: string
          name: string
          notes: string
          organization_id: string
          scene: NonNullable<Json>
          status: string
          updated_at: string
          vat_declaration: string
          vat_rate: number
          vat_scenario: string
          version: number
        }
        ComputedFields: never
        Insert: {
          address?: string
          client_id?: string | null
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          id?: string
          name: string
          notes?: string
          organization_id: string
          scene?: NonNullable<Json>
          status?: string
          updated_at?: string
          vat_declaration?: string
          vat_rate?: number
          vat_scenario?: string
          version?: number
        }
        Update: {
          address?: string
          client_id?: string | null
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          id?: string
          name?: string
          notes?: string
          organization_id?: string
          scene?: NonNullable<Json>
          status?: string
          updated_at?: string
          vat_declaration?: string
          vat_rate?: number
          vat_scenario?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "projects_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          created_at: string
          deleted_at: string | null
          email: string | null
          id: string
          name: string
          notes: string | null
          organization_id: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          organization_id?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          organization_id?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invitation: { Args: { _token: string }; Returns: string }
      can_read_costs: { Args: { _org: string }; Returns: boolean }
      can_read_scope: { Args: { _org: string }; Returns: boolean }
      create_invitation: {
        Args: {
          _email: string
          _org: string
          _role: Database["public"]["Enums"]["app_role"]
        }
        Returns: string
      }
      create_organization: {
        Args: { _language?: string; _name: string }
        Returns: string
      }
      duplicate_library_item: {
        Args: { _item: string; _org: string }
        Returns: string
      }
      has_permission: {
        Args: { _org: string; _perm: string }
        Returns: boolean
      }
      import_hardware_csv: {
        Args: { _org: string; _rows: Json }
        Returns: Json
      }
      import_materials_csv: {
        Args: { _org: string; _rows: Json }
        Returns: Json
      }
      is_org_member: { Args: { _org: string }; Returns: boolean }
      org_role: {
        Args: { _org: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      remove_member: {
        Args: { _org: string; _user: string }
        Returns: undefined
      }
      revoke_invitation: { Args: { _id: string }; Returns: undefined }
      save_project_scene: {
        Args: { _expected_version: number; _project: string; _scene: Json }
        Returns: number
      }
      set_member_role: {
        Args: {
          _org: string
          _role: Database["public"]["Enums"]["app_role"]
          _user: string
        }
        Returns: undefined
      }
      shares_org_with: { Args: { _user: string }; Returns: boolean }
      write_audit: {
        Args: {
          _action: string
          _details: Json
          _entity: string
          _entity_id: string
          _org: string
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "owner"
        | "admin"
        | "designer"
        | "sales"
        | "production"
        | "viewer"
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
      app_role: ["owner", "admin", "designer", "sales", "production", "viewer"],
    },
  },
} as const
