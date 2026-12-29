export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      agent_pro_cards: {
        Row: {
          owner_id: string;
          card_id: string;
          public_name: string;
          bio: string;
          opted_in: boolean;
          show_listings: boolean;
          consent_at: string | null;
        };
        Insert: {
          public_name: string;
          bio: string;
          opted_in: boolean;
          show_listings: boolean;
        };
        Update: {
          public_name?: string;
          bio?: string;
          opted_in?: boolean;
          show_listings?: boolean;
        };
        Relationships: [];
      };
      agent_pro_clients: {
        Row: {
          id: string;
          owner_id: string;
          client_label: string;
          needs: string;
          stage: string;
          follow_up_on: string | null;
          notes: string;
          consent_confirmed: boolean;
          consent_at: string;
          created_at: string;
        };
        Insert: {
          client_label: string;
          needs: string;
          stage: string;
          follow_up_on: string | null;
          notes: string;
          consent_confirmed: boolean;
        };
        Update: {
          client_label?: string;
          needs?: string;
          stage?: string;
          follow_up_on?: string | null;
          notes?: string;
        };
        Relationships: [];
      };
      agent_subscriptions: {
        Row: {
          id: string;
          agent_id: string;
          price_id: string;
          starts_at: string;
          ends_at: string;
          status: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      subscription_draft_audit: {
        Row: {
          id: string;
          subscription_id: string;
          actor_id: string;
          action: string;
          reason: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      listing_plans: {
        Row: {
          id: string;
          code: string;
          name: string;
          status: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      listing_plan_prices: {
        Row: {
          id: string;
          plan_id: string;
          version: number;
          price_twd: number;
          listing_quota: number;
          duration_days: number;
          effective_at: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      billing_audit_logs: {
        Row: {
          id: string;
          actor_id: string;
          plan_id: string;
          price_id: string | null;
          action: string;
          reason: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      member_favorites: {
        Row: { user_id: string; listing_id: string; created_at: string };
        Insert: { user_id: string; listing_id: string; created_at?: string };
        Update: { user_id?: string; listing_id?: string; created_at?: string };
        Relationships: [];
      };
      member_recent_views: {
        Row: { user_id: string; listing_id: string; viewed_at: string };
        Insert: { user_id: string; listing_id: string; viewed_at?: string };
        Update: { user_id?: string; listing_id?: string; viewed_at?: string };
        Relationships: [];
      };
      member_saved_searches: {
        Row: {
          id: string;
          user_id: string;
          label: string;
          transaction_type: Database["public"]["Enums"]["listing_transaction"];
          filters: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          label: string;
          transaction_type: Database["public"]["Enums"]["listing_transaction"];
          filters: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          label?: string;
          transaction_type?: Database["public"]["Enums"]["listing_transaction"];
          filters?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      agent_application_reviews: {
        Row: {
          application_id: string;
          created_at: string;
          from_status: Database["public"]["Enums"]["agent_application_status"];
          id: string;
          note: string | null;
          reviewer_id: string | null;
          carina_grant_id: string | null;
          to_status: Database["public"]["Enums"]["agent_application_status"];
        };
        ComputedFields: never;
        Insert: {
          application_id: string;
          created_at?: string;
          from_status: Database["public"]["Enums"]["agent_application_status"];
          id?: string;
          note?: string | null;
          reviewer_id?: string | null;
          carina_grant_id?: string | null;
          to_status: Database["public"]["Enums"]["agent_application_status"];
        };
        Update: {
          application_id?: string;
          created_at?: string;
          from_status?: Database["public"]["Enums"]["agent_application_status"];
          id?: string;
          note?: string | null;
          reviewer_id?: string | null;
          carina_grant_id?: string | null;
          to_status?: Database["public"]["Enums"]["agent_application_status"];
        };
        Relationships: [
          {
            foreignKeyName: "agent_application_reviews_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "agent_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "agent_application_reviews_reviewer_id_fkey";
            columns: ["reviewer_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      agent_applications: {
        Row: {
          branch_name: string | null;
          brokerage_license_number: string | null;
          company_tax_id: string | null;
          brokerage_name: string | null;
          contact_email: string | null;
          contact_phone: string | null;
          created_at: string;
          credential_number: string | null;
          credential_type: string | null;
          id: string;
          status: Database["public"]["Enums"]["agent_application_status"];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          branch_name?: string | null;
          brokerage_license_number?: string | null;
          company_tax_id?: string | null;
          brokerage_name?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          credential_number?: string | null;
          credential_type?: string | null;
          id?: string;
          status?: Database["public"]["Enums"]["agent_application_status"];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          branch_name?: string | null;
          brokerage_license_number?: string | null;
          company_tax_id?: string | null;
          brokerage_name?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          credential_number?: string | null;
          credential_type?: string | null;
          id?: string;
          status?: Database["public"]["Enums"]["agent_application_status"];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "agent_applications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      founding_agent_benefits: {
        Row: {
          created_at: string;
          ends_at: string;
          founding_slot: number;
          free_days: number;
          max_concurrent_listings: number;
          starts_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ends_at?: string;
          founding_slot: number;
          free_days?: number;
          max_concurrent_listings?: number;
          starts_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          ends_at?: string;
          founding_slot?: number;
          free_days?: number;
          max_concurrent_listings?: number;
          starts_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "founding_agent_benefits_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      listing_photos: {
        Row: {
          id: string;
          listing_id: string;
          object_path: string;
          mime_type: string;
          thumbnail_path: string | null;
          position: number;
          ready: boolean;
          created_at: string;
          recovery_claimed_at: string | null;
          recovery_token: string | null;
        };
        Insert: {
          id?: string;
          listing_id: string;
          object_path: string;
          thumbnail_path?: string | null;
          mime_type?: string;
          position: number;
          ready?: boolean;
          created_at?: string;
        };
        Update: {
          position?: number;
          ready?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "listing_photos_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "property_listings";
            referencedColumns: ["id"];
          },
        ];
      };
      property_listings: {
        Row: {
          id: string;
          agent_id: string;
          title: string;
          transaction_type: Database["public"]["Enums"]["listing_transaction"];
          property_type: Database["public"]["Enums"]["listing_property_type"];
          city: string;
          district: string;
          street_label: string;
          price_twd: number;
          area_ping: number;
          bedrooms: number;
          living_rooms: number;
          bathrooms: number;
          floor: number | null;
          total_floors: number | null;
          building_age_years: number | null;
          has_parking: boolean;
          description: string;
          status: Database["public"]["Enums"]["listing_status"];
          created_at: string;
          updated_at: string;
          published_at: string | null;
        };
        Insert: {
          id?: string;
          agent_id: string;
          title: string;
          transaction_type: Database["public"]["Enums"]["listing_transaction"];
          property_type: Database["public"]["Enums"]["listing_property_type"];
          city: string;
          district: string;
          street_label: string;
          price_twd: number;
          area_ping: number;
          bedrooms?: number;
          living_rooms?: number;
          bathrooms?: number;
          floor?: number | null;
          total_floors?: number | null;
          building_age_years?: number | null;
          has_parking?: boolean;
          description?: string;
          status?: Database["public"]["Enums"]["listing_status"];
          created_at?: string;
          updated_at?: string;
          published_at?: string | null;
        };
        Update: {
          id?: string;
          agent_id?: string;
          title?: string;
          transaction_type?: Database["public"]["Enums"]["listing_transaction"];
          property_type?: Database["public"]["Enums"]["listing_property_type"];
          city?: string;
          district?: string;
          street_label?: string;
          price_twd?: number;
          area_ping?: number;
          bedrooms?: number;
          living_rooms?: number;
          bathrooms?: number;
          floor?: number | null;
          total_floors?: number | null;
          building_age_years?: number | null;
          has_parking?: boolean;
          description?: string;
          status?: Database["public"]["Enums"]["listing_status"];
          created_at?: string;
          updated_at?: string;
          published_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "property_listings_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      property_listing_addresses: {
        Row: { listing_id: string; exact_address: string };
        Insert: { listing_id: string; exact_address: string };
        Update: { listing_id?: string; exact_address?: string };
        Relationships: [
          {
            foreignKeyName: "property_listing_addresses_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: true;
            referencedRelation: "property_listings";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string;
          email: string;
          id: string;
          status: Database["public"]["Enums"]["account_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name: string;
          email: string;
          id: string;
          status?: Database["public"]["Enums"]["account_status"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          email?: string;
          id?: string;
          status?: Database["public"]["Enums"]["account_status"];
          updated_at?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      public_property_listings: {
        Row: Omit<
          Database["public"]["Tables"]["property_listings"]["Row"],
          "agent_id" | "status" | "created_at"
        >;
        Relationships: [];
      };
    };
    Functions: {
      carina_control: {
        Args: { _action: string; _fingerprint?: string };
        Returns: Json;
      };
      get_agent_pro_card: { Args: { _card: string }; Returns: Json };
      set_agent_pro_qualification: {
        Args: { _expected: string; _target: string; _valid_until: string | null; _reason: string };
        Returns: boolean;
      };
      current_member_active: { Args: Record<string, never>; Returns: boolean };
      create_listing_inquiry: {
        Args: { _expected: string; _listing: string; _message: string; _consent: string };
        Returns: string;
      };
      my_listing_inquiries: {
        Args: { _expected: string; _scope: string };
        Returns: Json;
      };
      update_listing_inquiry: {
        Args: { _expected: string; _inquiry: string; _from: string; _to: string };
        Returns: boolean;
      };
      create_agent_subscription_draft: {
        Args: {
          _expected: string;
          _agent: string;
          _price: string;
          _starts: string;
          _reason: string;
        };
        Returns: string;
      };
      cancel_agent_subscription_draft: {
        Args: { _expected: string; _subscription: string; _reason: string };
        Returns: boolean;
      };
      preview_agent_subscription_quota: {
        Args: { _expected: string; _subscription: string };
        Returns: Json;
      };
      create_listing_plan: {
        Args: { _expected: string; _code: string; _name: string; _reason: string };
        Returns: string;
      };
      append_listing_plan_price: {
        Args: {
          _expected: string;
          _plan: string;
          _price: number;
          _quota: number;
          _days: number;
          _effective: string;
          _reason: string;
        };
        Returns: string;
      };
      archive_listing_plan: {
        Args: { _expected: string; _plan: string; _reason: string };
        Returns: boolean;
      };
      current_platform_founder: { Args: Record<string, never>; Returns: boolean };
      manage_platform_admin: {
        Args: { _expected: string; _target: string; _grant: boolean; _reason: string };
        Returns: boolean;
      };
      set_founder_member_status: {
        Args: {
          _expected: string;
          _target: string;
          _from: Database["public"]["Enums"]["account_status"];
          _to: Database["public"]["Enums"]["account_status"];
          _reason: string;
        };
        Returns: boolean;
      };
      set_founder_listing_block: {
        Args: { _expected: string; _listing: string; _block: boolean; _reason: string };
        Returns: boolean;
      };
      search_founder_operations: {
        Args: { _expected: string; _query: string };
        Returns: Json;
      };
      search_founder_members: {
        Args: { _expected: string; _query: string };
        Returns: Json;
      };
      platform_founder_overview: {
        Args: { _expected: string };
        Returns: Json;
      };
      set_member_favorite: {
        Args: { _expected: string; _listing: string; _save: boolean };
        Returns: boolean;
      };
      save_member_search: {
        Args: {
          _expected: string;
          _label: string;
          _mode: Database["public"]["Enums"]["listing_transaction"];
          _filters: Json;
        };
        Returns: string;
      };
      record_member_view: {
        Args: { _expected: string; _listing: string };
        Returns: undefined;
      };
      can_manage_listing_photos: { Args: { _listing: string }; Returns: boolean };
      begin_listing_photo_delete: {
        Args: { _listing: string; _photo: string };
        Returns: Database["public"]["Tables"]["listing_photos"]["Row"];
      };
      claim_stale_listing_photo: {
        Args: { _photo: string };
        Returns: Database["public"]["Tables"]["listing_photos"]["Row"] | null;
      };
      finish_listing_photo_recovery: {
        Args: { _photo: string; _token: string };
        Returns: boolean;
      };
      reserve_listing_photo_format: {
        Args: { _listing: string; _mime: string };
        Returns: Database["public"]["Tables"]["listing_photos"]["Row"];
      };
      reserve_listing_photo: {
        Args: { _listing: string };
        Returns: Database["public"]["Tables"]["listing_photos"]["Row"];
      };
      reorder_listing_photos: {
        Args: { _listing: string; _ids: string[] };
        Returns: undefined;
      };
      save_listing_draft: {
        Args: { _listing_id: string | null; _fields: Json; _exact_address: string };
        Returns: string;
      };
      set_listing_publication: {
        Args: { _listing_id: string; _publish: boolean };
        Returns: Database["public"]["Tables"]["property_listings"]["Row"];
      };
      listing_is_visible: {
        Args: { _listing: string };
        Returns: boolean;
      };
      resubmit_agent_application_v2: {
        Args: {
          _company_tax_id: string;
          _brokerage_name: string;
          _branch_name: string;
          _brokerage_license_number: string;
          _credential_type: string;
          _credential_number: string;
          _contact_email: string;
          _contact_phone: string;
        };
        Returns: Database["public"]["Tables"]["agent_applications"]["Row"];
      };
      review_agent_checked: {
        Args: {
          _id: string;
          _version: string;
          _decision: string;
          _note: string;
          _business: boolean;
          _permit: boolean;
          _credential: boolean;
          _employment: boolean;
          _license: string;
          _until: string | null;
          _evidence: string;
        };
        Returns: boolean;
      };
      resubmit_agent_application: {
        Args: {
          _brokerage_name: string;
          _branch_name: string;
          _brokerage_license_number: string;
          _credential_type: string;
          _credential_number: string;
          _contact_email: string;
          _contact_phone: string;
        };
        Returns: Database["public"]["Tables"]["agent_applications"]["Row"];
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      review_agent_application: {
        Args: {
          _application_id: string;
          _new_status: Database["public"]["Enums"]["agent_application_status"];
          _note?: string;
        };
        Returns: {
          branch_name: string | null;
          brokerage_license_number: string | null;
          company_tax_id: string | null;
          brokerage_name: string | null;
          contact_email: string | null;
          contact_phone: string | null;
          created_at: string;
          credential_number: string | null;
          credential_type: string | null;
          id: string;
          status: Database["public"]["Enums"]["agent_application_status"];
          updated_at: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "agent_applications";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
    };
    Enums: {
      account_status: "active" | "suspended";
      agent_application_status: "pending" | "approved" | "rejected" | "needs_revision";
      app_role: "consumer" | "agent" | "admin";
      listing_transaction: "sale" | "rent";
      listing_property_type: "apartment" | "elevator_building" | "townhouse" | "walkup" | "studio";
      listing_status: "draft" | "published" | "unlisted";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      account_status: ["active", "suspended"],
      agent_application_status: ["pending", "approved", "rejected", "needs_revision"],
      app_role: ["consumer", "agent", "admin"],
      listing_transaction: ["sale", "rent"],
      listing_property_type: ["apartment", "elevator_building", "townhouse", "walkup", "studio"],
      listing_status: ["draft", "published", "unlisted"],
    },
  },
} as const;
