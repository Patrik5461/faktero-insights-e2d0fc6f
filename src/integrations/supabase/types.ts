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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      company_bank_accounts: {
        Row: {
          id: string
          company_id: string
          name: string | null
          iban: string
          swift: string | null
          bank_name: string | null
          currency: string
          is_default: boolean
          position: number
          created_at: string
          updated_at: string
          pohoda_skratka: string | null
        }
        Insert: {
          id?: string
          company_id: string
          name?: string | null
          iban: string
          swift?: string | null
          bank_name?: string | null
          currency?: string
          is_default?: boolean
          position?: number
          created_at?: string
          updated_at?: string
          pohoda_skratka?: string | null
        }
        Update: {
          id?: string
          company_id?: string
          name?: string | null
          iban?: string
          swift?: string | null
          bank_name?: string | null
          currency?: string
          is_default?: boolean
          position?: number
          created_at?: string
          updated_at?: string
          pohoda_skratka?: string | null
        }
        Relationships: []
      }
      other_document_files: {
        Row: {
          id: string
          document_id: string
          company_id: string
          path: string
          name: string
          mime: string | null
          size: number | null
          position: number
          created_at: string
        }
        Insert: {
          id?: string
          document_id: string
          company_id: string
          path: string
          name: string
          mime?: string | null
          size?: number | null
          position?: number
          created_at?: string
        }
        Update: {
          id?: string
          document_id?: string
          company_id?: string
          path?: string
          name?: string
          mime?: string | null
          size?: number | null
          position?: number
          created_at?: string
        }
        Relationships: []
      }
      other_documents: {
        Row: {
          subor_hash: string | null
          nahrane_at: string | null
          odosielatel_mailu: string | null
          id: string
          company_id: string
          kind: string
          sender: string | null
          subject: string | null
          received_date: string
          amount: number | null
          currency: string
          due_date: string | null
          note: string | null
          status: string
          processed_at: string | null
          processed_by: string | null
          exported_at: string | null
          employee_id: string | null
          financing_contract_id: string | null
          created_by: string | null
          created_at: string
          updated_at: string
          priecinok: string | null
          inbox_message_id: string | null
          stitky: string[]
          variable_symbol: string | null
          iban: string | null
          paid_at: string | null
        }
        Insert: {
          subor_hash?: string | null
          nahrane_at?: string | null
          odosielatel_mailu?: string | null
          id?: string
          company_id: string
          kind?: string
          sender?: string | null
          subject?: string | null
          received_date?: string
          amount?: number | null
          currency?: string
          due_date?: string | null
          note?: string | null
          status?: string
          processed_at?: string | null
          processed_by?: string | null
          exported_at?: string | null
          employee_id?: string | null
          financing_contract_id?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          priecinok?: string | null
          inbox_message_id?: string | null
          stitky?: string[]
          variable_symbol?: string | null
          iban?: string | null
          paid_at?: string | null
        }
        Update: {
          subor_hash?: string | null
          nahrane_at?: string | null
          odosielatel_mailu?: string | null
          id?: string
          company_id?: string
          kind?: string
          sender?: string | null
          subject?: string | null
          received_date?: string
          amount?: number | null
          currency?: string
          due_date?: string | null
          note?: string | null
          status?: string
          processed_at?: string | null
          processed_by?: string | null
          exported_at?: string | null
          employee_id?: string | null
          financing_contract_id?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          priecinok?: string | null
          inbox_message_id?: string | null
          stitky?: string[]
          variable_symbol?: string | null
          iban?: string | null
          paid_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "other_documents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "other_documents_financing_contract_id_fkey"
            columns: ["financing_contract_id"]
            isOneToOne: false
            referencedRelation: "financing_contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_navrhy_zauctovania: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          doklad_id: string
          doklad_typ: string
          navrh: Json
          odtlacok: string
          stav: string
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          doklad_id: string
          doklad_typ: string
          navrh?: Json
          odtlacok: string
          stav: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          doklad_id?: string
          doklad_typ?: string
          navrh?: Json
          odtlacok?: string
          stav?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_navrhy_zauctovania_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_actions: {
        Row: {
          action_type: string
          company_id: string
          created_at: string
          id: string
          payload: Json | null
          status: string
          user_id: string
        }
        Insert: {
          action_type: string
          company_id: string
          created_at?: string
          id?: string
          payload?: Json | null
          status?: string
          user_id: string
        }
        Update: {
          action_type?: string
          company_id?: string
          created_at?: string
          id?: string
          payload?: Json | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_actions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_conversations: {
        Row: {
          company_id: string
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_pouzitie: {
        Row: {
          chyba: string | null
          company_id: string | null
          created_at: string
          id: number
          model: string
          nahrada: boolean
          ok: boolean
          poskytovatel: string
          trvanie_ms: number | null
          ucel: string
          vstupne_tokeny: number | null
          vystupne_tokeny: number | null
        }
        Insert: {
          chyba?: string | null
          company_id?: string | null
          created_at?: string
          id?: never
          model: string
          nahrada?: boolean
          ok?: boolean
          poskytovatel: string
          trvanie_ms?: number | null
          ucel?: string
          vstupne_tokeny?: number | null
          vystupne_tokeny?: number | null
        }
        Update: {
          chyba?: string | null
          company_id?: string | null
          created_at?: string
          id?: never
          model?: string
          nahrada?: boolean
          ok?: boolean
          poskytovatel?: string
          trvanie_ms?: number | null
          ucel?: string
          vstupne_tokeny?: number | null
          vystupne_tokeny?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_pouzitie_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          metadata: Json | null
          role: string
        }
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          metadata?: Json | null
          role: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          key_hash: string
          last_used_at: string | null
          mode: Database["public"]["Enums"]["api_key_mode"]
          name: string
          prefix: string
          revoked_at: string | null
          expires_at: string | null
          ucet_user_id: string | null
          firmy: string[] | null
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          key_hash: string
          last_used_at?: string | null
          mode?: Database["public"]["Enums"]["api_key_mode"]
          name: string
          prefix: string
          revoked_at?: string | null
          expires_at?: string | null
          ucet_user_id?: string | null
          firmy?: string[] | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          key_hash?: string
          last_used_at?: string | null
          mode?: Database["public"]["Enums"]["api_key_mode"]
          name?: string
          prefix?: string
          revoked_at?: string | null
          expires_at?: string | null
          ucet_user_id?: string | null
          firmy?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      api_logs: {
        Row: {
          api_key_id: string | null
          company_id: string | null
          created_at: string
          duration_ms: number | null
          id: string
          ip: string | null
          method: string
          path: string
          request_body: Json | null
          response_body: Json | null
          status: number
          user_agent: string | null
        }
        Insert: {
          api_key_id?: string | null
          company_id?: string | null
          created_at?: string
          duration_ms?: number | null
          id?: string
          ip?: string | null
          method: string
          path: string
          request_body?: Json | null
          response_body?: Json | null
          status: number
          user_agent?: string | null
        }
        Update: {
          api_key_id?: string | null
          company_id?: string | null
          created_at?: string
          duration_ms?: number | null
          id?: string
          ip?: string | null
          method?: string
          path?: string
          request_body?: Json | null
          response_body?: Json | null
          status?: number
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "api_logs_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      app_crashes: {
        Row: {
          balicek: string
          created_at: string
          id: string
          system: string | null
          typ: string
          vypis: string
        }
        Insert: {
          balicek: string
          created_at?: string
          id?: string
          system?: string | null
          typ?: string
          vypis: string
        }
        Update: {
          balicek?: string
          created_at?: string
          id?: string
          system?: string | null
          typ?: string
          vypis?: string
        }
        Relationships: []
      }
      bank_accounts: {
        Row: {
          account_name: string | null
          balance: number
          bank_connection_id: string
          booked_balance: number | null
          company_id: string
          created_at: string
          currency: string
          external_account_id: string | null
          iban: string | null
          id: string
          last_synced_at: string | null
          unavailable_reason: string | null
          unavailable_since: string | null
          updated_at: string
          pohyby_ok_at: string | null
          pohyby_chyba: string | null
          pohyby_chyba_suhlas: string | null
        }
        Insert: {
          account_name?: string | null
          balance?: number
          bank_connection_id: string
          booked_balance?: number | null
          company_id: string
          created_at?: string
          currency?: string
          external_account_id?: string | null
          iban?: string | null
          id?: string
          last_synced_at?: string | null
          unavailable_reason?: string | null
          unavailable_since?: string | null
          updated_at?: string
          pohyby_ok_at?: string | null
          pohyby_chyba?: string | null
          pohyby_chyba_suhlas?: string | null
        }
        Update: {
          account_name?: string | null
          balance?: number
          bank_connection_id?: string
          booked_balance?: number | null
          company_id?: string
          created_at?: string
          currency?: string
          external_account_id?: string | null
          iban?: string | null
          id?: string
          last_synced_at?: string | null
          unavailable_reason?: string | null
          unavailable_since?: string | null
          updated_at?: string
          pohyby_ok_at?: string | null
          pohyby_chyba?: string | null
          pohyby_chyba_suhlas?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bank_accounts_bank_connection_id_fkey"
            columns: ["bank_connection_id"]
            isOneToOne: false
            referencedRelation: "bank_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_connections: {
        Row: {
          access_token: string | null
          company_id: string
          consent_id: string | null
          created_at: string
          id: string
          last_synced_at: string | null
          metadata: Json
          provider: string
          refresh_token: string | null
          status: string
          token_expires_at: string | null
          updated_at: string
        }
        Insert: {
          access_token?: string | null
          company_id: string
          consent_id?: string | null
          created_at?: string
          id?: string
          last_synced_at?: string | null
          metadata?: Json
          provider?: string
          refresh_token?: string | null
          status?: string
          token_expires_at?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          company_id?: string
          consent_id?: string | null
          created_at?: string
          id?: string
          last_synced_at?: string | null
          metadata?: Json
          provider?: string
          refresh_token?: string | null
          status?: string
          token_expires_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_connections_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_payments: {
        Row: {
          amount: number
          authorization_id: string | null
          bank_connection_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          creditor_iban: string
          creditor_name: string
          currency: string
          debtor_iban: string | null
          end_to_end_id: string | null
          error_message: string | null
          id: string
          metadata: Json
          payment_id: string | null
          purchase_invoice_id: string | null
          remittance_info: string | null
          requested_execution_date: string | null
          sca_status: string | null
          status: string
          transaction_status: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          authorization_id?: string | null
          bank_connection_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          creditor_iban: string
          creditor_name: string
          currency?: string
          debtor_iban?: string | null
          end_to_end_id?: string | null
          error_message?: string | null
          id?: string
          metadata?: Json
          payment_id?: string | null
          purchase_invoice_id?: string | null
          remittance_info?: string | null
          requested_execution_date?: string | null
          sca_status?: string | null
          status?: string
          transaction_status?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          authorization_id?: string | null
          bank_connection_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          creditor_iban?: string
          creditor_name?: string
          currency?: string
          debtor_iban?: string | null
          end_to_end_id?: string | null
          error_message?: string | null
          id?: string
          metadata?: Json
          payment_id?: string | null
          purchase_invoice_id?: string | null
          remittance_info?: string | null
          requested_execution_date?: string | null
          sca_status?: string | null
          status?: string
          transaction_status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_payments_bank_connection_id_fkey"
            columns: ["bank_connection_id"]
            isOneToOne: false
            referencedRelation: "bank_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_payments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_payments_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_statements: {
        Row: {
          bank_account_id: string
          company_id: string
          created_at: string
          error: string | null
          export_type: string
          file_size: number | null
          id: string
          period_end: string
          period_start: string
          source: string
          statement_id: string | null
          status: string
          storage_path: string | null
          task_id: string | null
          updated_at: string
        }
        Insert: {
          bank_account_id: string
          company_id: string
          created_at?: string
          error?: string | null
          export_type: string
          file_size?: number | null
          id?: string
          period_end: string
          period_start: string
          source?: string
          statement_id?: string | null
          status?: string
          storage_path?: string | null
          task_id?: string | null
          updated_at?: string
        }
        Update: {
          bank_account_id?: string
          company_id?: string
          created_at?: string
          error?: string | null
          export_type?: string
          file_size?: number | null
          id?: string
          period_end?: string
          period_start?: string
          source?: string
          statement_id?: string | null
          status?: string
          storage_path?: string | null
          task_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_statements_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_statements_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_transactions: {
        Row: {
          amount: number
          bank_account_id: string
          booking_date: string
          company_id: string
          counterparty: string | null
          created_at: string
          currency: string
          description: string | null
          id: string
          matched_expense_id: string | null
          matched_installment_id: string | null
          matched_other_document_id: string | null
          matched_invoice_id: string | null
          matched_purchase_invoice_id: string | null
          transaction_reference: string | null
          variable_symbol: string | null
          zdroj: string | null
          counterparty_iban: string | null
          vybavenie: string | null
          vybavenie_poznamka: string | null
          vybavenie_pravidlo_id: string | null
          vybavene_at: string | null
          vybavil: string | null
          exported_at: string | null
          export_job_id: string | null
          pohoda_cislo: string | null
        }
        Insert: {
          amount: number
          bank_account_id: string
          booking_date: string
          company_id: string
          counterparty?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          matched_expense_id?: string | null
          matched_installment_id?: string | null
          matched_other_document_id?: string | null
          matched_invoice_id?: string | null
          matched_purchase_invoice_id?: string | null
          transaction_reference?: string | null
          variable_symbol?: string | null
          zdroj?: string | null
          counterparty_iban?: string | null
          vybavenie?: string | null
          vybavenie_poznamka?: string | null
          vybavenie_pravidlo_id?: string | null
          vybavene_at?: string | null
          vybavil?: string | null
          exported_at?: string | null
          export_job_id?: string | null
          pohoda_cislo?: string | null
        }
        Update: {
          amount?: number
          bank_account_id?: string
          booking_date?: string
          company_id?: string
          counterparty?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          matched_expense_id?: string | null
          matched_installment_id?: string | null
          matched_other_document_id?: string | null
          matched_invoice_id?: string | null
          matched_purchase_invoice_id?: string | null
          transaction_reference?: string | null
          variable_symbol?: string | null
          zdroj?: string | null
          counterparty_iban?: string | null
          vybavenie?: string | null
          vybavenie_poznamka?: string | null
          vybavenie_pravidlo_id?: string | null
          vybavene_at?: string | null
          vybavil?: string | null
          exported_at?: string | null
          export_job_id?: string | null
          pohoda_cislo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bank_transactions_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_transactions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_transactions_matched_expense_id_fkey"
            columns: ["matched_expense_id"]
            isOneToOne: false
            referencedRelation: "expense_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_transactions_matched_installment_id_fkey"
            columns: ["matched_installment_id"]
            isOneToOne: false
            referencedRelation: "financing_installments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_transactions_matched_invoice_id_fkey"
            columns: ["matched_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_transactions_matched_purchase_invoice_id_fkey"
            columns: ["matched_purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_webhook_events: {
        Row: {
          created_at: string
          error_message: string | null
          headers: Json | null
          id: string
          method: string
          path: string
          payload: Json | null
          processed: boolean
          processed_at: string | null
          provider: string
          raw_body: string | null
          source_ip: string | null
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          headers?: Json | null
          id?: string
          method: string
          path: string
          payload?: Json | null
          processed?: boolean
          processed_at?: string | null
          provider?: string
          raw_body?: string | null
          source_ip?: string | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          headers?: Json | null
          id?: string
          method?: string
          path?: string
          payload?: Json | null
          processed?: boolean
          processed_at?: string | null
          provider?: string
          raw_body?: string | null
          source_ip?: string | null
        }
        Relationships: []
      }
      banka_notifikacie_adresy: {
        Row: {
          active: boolean
          bank_account_id: string
          banka: string
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          last_received_at: string | null
          token: string
        }
        Insert: {
          active?: boolean
          bank_account_id: string
          banka?: string
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_received_at?: string | null
          token: string
        }
        Update: {
          active?: boolean
          bank_account_id?: string
          banka?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_received_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "banka_notifikacie_adresy_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "banka_notifikacie_adresy_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      banka_notifikacie_maily: {
        Row: {
          adresa_id: string | null
          bank_account_id: string | null
          bank_transaction_id: string | null
          banka: string | null
          company_id: string
          dovod: string | null
          from_email: string | null
          id: string
          message_id: string | null
          overenie: string | null
          provider_email_id: string | null
          received_at: string
          sposob: string | null
          stav: string
          subject: string | null
          text_mailu: string | null
          udaje: Json
          vyriesene_at: string | null
          vyriesil: string | null
        }
        Insert: {
          adresa_id?: string | null
          bank_account_id?: string | null
          bank_transaction_id?: string | null
          banka?: string | null
          company_id: string
          dovod?: string | null
          from_email?: string | null
          id?: string
          message_id?: string | null
          overenie?: string | null
          provider_email_id?: string | null
          received_at?: string
          sposob?: string | null
          stav?: string
          subject?: string | null
          text_mailu?: string | null
          udaje?: Json
          vyriesene_at?: string | null
          vyriesil?: string | null
        }
        Update: {
          adresa_id?: string | null
          bank_account_id?: string | null
          bank_transaction_id?: string | null
          banka?: string | null
          company_id?: string
          dovod?: string | null
          from_email?: string | null
          id?: string
          message_id?: string | null
          overenie?: string | null
          provider_email_id?: string | null
          received_at?: string
          sposob?: string | null
          stav?: string
          subject?: string | null
          text_mailu?: string | null
          udaje?: Json
          vyriesene_at?: string | null
          vyriesil?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "banka_notifikacie_maily_adresa_id_fkey"
            columns: ["adresa_id"]
            isOneToOne: false
            referencedRelation: "banka_notifikacie_adresy"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "banka_notifikacie_maily_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "banka_notifikacie_maily_bank_transaction_id_fkey"
            columns: ["bank_transaction_id"]
            isOneToOne: false
            referencedRelation: "bank_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "banka_notifikacie_maily_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_events: {
        Row: {
          company_id: string | null
          created_at: string
          event_type: string
          id: string
          payload: Json | null
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          event_type: string
          id?: string
          payload?: Json | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          payload?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_payments: {
        Row: {
          prenesenie_dph: boolean
          amount_cents: number
          company_id: string
          created_at: string
          currency: string
          id: string
          paid_at: string | null
          plan_slug: string | null
          provider: string
          provider_payment_id: string
          raw_response: Json | null
          status: string
          subscription_id: string | null
          updated_at: string
        }
        Insert: {
          prenesenie_dph?: boolean
          amount_cents: number
          company_id: string
          created_at?: string
          currency?: string
          id?: string
          paid_at?: string | null
          plan_slug?: string | null
          provider?: string
          provider_payment_id: string
          raw_response?: Json | null
          status: string
          subscription_id?: string | null
          updated_at?: string
        }
        Update: {
          prenesenie_dph?: boolean
          amount_cents?: number
          company_id?: string
          created_at?: string
          currency?: string
          id?: string
          paid_at?: string | null
          plan_slug?: string | null
          provider?: string
          provider_payment_id?: string
          raw_response?: Json | null
          status?: string
          subscription_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_payments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_payments_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_entries: {
        Row: {
          pokladna_id: string | null
          amount: number
          category: string | null
          company_id: string
          created_at: string
          created_by: string | null
          description: string
          entry_date: string
          entry_number: string
          export_job_id: string | null
          exported_at: string | null
          id: string
          note: string | null
          pohoda_cislo: string | null
          type: Database["public"]["Enums"]["cash_entry_type"]
          updated_at: string
          number_series_id: string | null
          pohoda_verzia: number
        }
        Insert: {
          pokladna_id?: string | null
          amount: number
          category?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          description: string
          entry_date?: string
          entry_number: string
          export_job_id?: string | null
          exported_at?: string | null
          id?: string
          note?: string | null
          pohoda_cislo?: string | null
          type: Database["public"]["Enums"]["cash_entry_type"]
          updated_at?: string
          number_series_id?: string | null
          pohoda_verzia?: number
        }
        Update: {
          pokladna_id?: string | null
          amount?: number
          category?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          description?: string
          entry_date?: string
          entry_number?: string
          export_job_id?: string | null
          exported_at?: string | null
          id?: string
          note?: string | null
          pohoda_cislo?: string | null
          type?: Database["public"]["Enums"]["cash_entry_type"]
          updated_at?: string
          number_series_id?: string | null
          pohoda_verzia?: number
        }
        Relationships: [
          {
            foreignKeyName: "cash_entries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_entries_export_job_id_fkey"
            columns: ["export_job_id"]
            isOneToOne: false
            referencedRelation: "export_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      commander_connections: {
        Row: {
          auto_sync_daily: boolean
          company_id: string
          created_at: string
          enabled: boolean
          encrypted_password: string
          error_message: string | null
          id: string
          last_sync_at: string | null
          sync_status: string | null
          updated_at: string
          username: string
        }
        Insert: {
          auto_sync_daily?: boolean
          company_id: string
          created_at?: string
          enabled?: boolean
          encrypted_password: string
          error_message?: string | null
          id?: string
          last_sync_at?: string | null
          sync_status?: string | null
          updated_at?: string
          username: string
        }
        Update: {
          auto_sync_daily?: boolean
          company_id?: string
          created_at?: string
          enabled?: boolean
          encrypted_password?: string
          error_message?: string | null
          id?: string
          last_sync_at?: string | null
          sync_status?: string | null
          updated_at?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "commander_connections_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      commander_sync_logs: {
        Row: {
          company_id: string
          created_at: string
          id: string
          message: string | null
          raw_response: Json | null
          status: string
          sync_type: string
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          message?: string | null
          raw_response?: Json | null
          status: string
          sync_type: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          message?: string | null
          raw_response?: Json | null
          status?: string
          sync_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "commander_sync_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      commander_vehicle_links: {
        Row: {
          commander_license_plate: string | null
          commander_vehicle_id: string
          commander_vehicle_name: string | null
          company_id: string
          created_at: string
          faktero_vehicle_id: string | null
          id: string
          last_synced_at: string | null
          updated_at: string
        }
        Insert: {
          commander_license_plate?: string | null
          commander_vehicle_id: string
          commander_vehicle_name?: string | null
          company_id: string
          created_at?: string
          faktero_vehicle_id?: string | null
          id?: string
          last_synced_at?: string | null
          updated_at?: string
        }
        Update: {
          commander_license_plate?: string | null
          commander_vehicle_id?: string
          commander_vehicle_name?: string | null
          company_id?: string
          created_at?: string
          faktero_vehicle_id?: string | null
          id?: string
          last_synced_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commander_vehicle_links_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commander_vehicle_links_faktero_vehicle_id_fkey"
            columns: ["faktero_vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      blokovane_domeny: {
        Row: {
          created_at: string
          domena: string
          zdroj: string
        }
        Insert: {
          created_at?: string
          domena: string
          zdroj?: string
        }
        Update: {
          created_at?: string
          domena?: string
          zdroj?: string
        }
        Relationships: []
      }
      odosielanie_mailov: {
        Row: {
          adresati: string[]
          cez: string | null
          chyba: string | null
          company_id: string
          created_at: string
          doklad_id: string | null
          druh: string
          id: string
          pocet: number
          predmet: string | null
          stav: string
          user_id: string | null
        }
        Insert: {
          adresati: string[]
          cez?: string | null
          chyba?: string | null
          company_id: string
          created_at?: string
          doklad_id?: string | null
          druh: string
          id?: string
          pocet: number
          predmet?: string | null
          stav?: string
          user_id?: string | null
        }
        Update: {
          adresati?: string[]
          cez?: string | null
          chyba?: string | null
          company_id?: string
          created_at?: string
          doklad_id?: string | null
          druh?: string
          id?: string
          pocet?: number
          predmet?: string | null
          stav?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "odosielanie_mailov_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      odosielanie_zablokovane: {
        Row: {
          adresati_pocet: number
          company_id: string
          created_at: string
          detail: string | null
          dovod: string
          druh: string | null
          id: string
          len_vystraha: boolean
          predmet: string | null
          ukazka: string | null
          user_id: string | null
        }
        Insert: {
          adresati_pocet?: number
          company_id: string
          created_at?: string
          detail?: string | null
          dovod: string
          druh?: string | null
          id?: string
          len_vystraha?: boolean
          predmet?: string | null
          ukazka?: string | null
          user_id?: string | null
        }
        Update: {
          adresati_pocet?: number
          company_id?: string
          created_at?: string
          detail?: string | null
          dovod?: string
          druh?: string | null
          id?: string
          len_vystraha?: boolean
          predmet?: string | null
          ukazka?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "odosielanie_zablokovane_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          kurz_de_zdroj: string
          pohoda_clenenie_dph_prijata_pdp: string | null
          uctovny_program: string
          uctovanie_nastavenia: Json
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          default_currency: string
          dic: string | null
          email: string | null
          email_default_message: string | null
          email_default_subject: string | null
          email_reply_to: string | null
          email_sender_name: string | null
          iban: string | null
          ic_dph: string | null
          ico: string | null
          id: string
          invoice_accent_color: string
          invoice_language: string | null
          invoice_vzhlad: string | null
          invoice_footer: string | null
          invoice_number_format: string
          invoice_show_logo: boolean
          invoice_show_stamp: boolean
          stamp_url: string | null
          locked_until: string | null
          logo_url: string | null
          module_employees: boolean
          name: string
          odosielanie_overene: boolean
          odosielanie_pozastavene: boolean
          odosielanie_pozastavene_at: string | null
          odosielanie_pozastavene_dovod: string | null
          odovzdanie_automaticky: boolean
          online_payments_enabled: boolean
          phone: string | null
          pohoda_banka: string | null
          pohoda_ciselniky_nacitane_at: string | null
          pohoda_clenenie_dph_doklady: string | null
          pohoda_nacitat_ciselniky: boolean
          pohoda_predkontacia_doklady: string | null
          pohoda_clenenie_dph: string | null
          pohoda_clenenie_dph_pdp: string | null
          pohoda_clenenie_dph_prijata: string | null
          pohoda_konektor_upozorneny_at: string | null
          pohoda_odkaz_na_pdf: boolean
          pohoda_pokladna: string | null
          pohoda_posielat_adresar: boolean
          pohoda_posielat_pohyby: boolean
          pohoda_posielat_sklad: boolean
          pohoda_posielat_zakazky: boolean
          pohoda_posielat_banku: boolean
          pohoda_predkontacia: string | null
          pohoda_predkontacia_banka: string | null
          pohoda_predkontacia_dobropis: string | null
          pohoda_predkontacia_pokladna: string | null
          pohoda_predkontacia_prijata: string | null
          pohoda_predkontacia_rozuctovat: string | null
          pohoda_predkontacia_samozdanenie_dan: string | null
          pohoda_predkontacia_samozdanenie_odpocet: string | null
          pohoda_predkontacia_zaloha: string | null
          pohoda_predkontacie_oznaceni: Json | null
          pohoda_sklad: string | null
          preferred_accounting_system: Database["public"]["Enums"]["accounting_system"]
          reminder_days_1: number
          reminder_days_2: number
          reminder_days_3: number
          reminder_message_1: string | null
          reminder_message_2: string | null
          reminder_message_3: string | null
          reminder_subject_1: string | null
          reminder_subject_2: string | null
          reminder_subject_3: string | null
          reminders_enabled: boolean
          street: string | null
          suspended_at: string | null
          suspended_reason: string | null
          testovacia_pre: string | null
          swift: string | null
          uctovnik_email: string | null
          updated_at: string
          website: string | null
          zip: string | null
          vat_payer: boolean
          vat_payer_do: string | null
          vat_payer_od: string | null
          vat_scheme: string | null
          registergericht: string | null
          handelsregister_nr: string | null
          registracia_text: string | null
          register_sud: string | null
          register_oddiel: string | null
          register_vlozka: string | null
          geschaeftsfuehrer: string | null
          dan_z_prijatej_platby: boolean
          de_dauerfrist: boolean
          de_ustva_obdobie: string
          de_versteuerung: string
          pohoda_blocky_agenda: string
          pohoda_rad_prijate: string | null
          pohoda_rad_doklady: string | null
          pohoda_rad_pokladna: string | null
          pohoda_rad_interne: string | null
          pohoda_rad_samozdanenie: string | null
          pohoda_stredisko: string | null
          pohoda_odkaz_na_doklady: boolean
          pohoda_polozky_blockov: boolean
          schvalovanie_zapnute: boolean
          schvalovanie_od: string | null
          schvalovanie_agendy: string[]
          schvalovanie_auto_pod: number | null
          schvalovanie_odoslanie: boolean
          mail_povoleni_odosielatelia: string[]
          poznamky_sablony: string[]
          pohoda_dobropis_kladny: boolean
          pohoda_parovaci_symbol: string
          pohoda_predkontacia_zaokruhlenie: string | null
          qr_blocky_do_nespracovanych: boolean
          povinne_polia_dokladu: string[]
          auto_uctovanie_rezim: string
          auto_uctovanie_limit: number
          auto_uctovanie_od: string
          kv_clenenie_faktura: string | null
          kv_clenenie_prijata: string | null
          kv_clenenie_doklady: string | null
          pohoda_predkontacia_zaokruhlenie_plus: string | null
          pohoda_predkontacia_zaokruhlenie_minus: string | null
          pohoda_clenenie_dph_zaokruhlenie_plus: string | null
          pohoda_clenenie_dph_zaokruhlenie_minus: string | null
          kv_clenenie_zaokruhlenie_plus: string | null
          kv_clenenie_zaokruhlenie_minus: string | null
          invoice_intro_default: string | null
          pohoda_ico_z_mena: boolean
          mail_ukladat_bez_dokladu: boolean
          efaktura_upozornenie_email: boolean
          dph_auto_overenie: boolean
          dph_overit_od: string | null
          dph_overene_at: string | null
        }
        Insert: {
          kurz_de_zdroj?: string
          pohoda_clenenie_dph_prijata_pdp?: string | null
          uctovny_program?: string
          uctovanie_nastavenia?: Json
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          default_currency?: string
          dic?: string | null
          email?: string | null
          email_default_message?: string | null
          email_default_subject?: string | null
          email_reply_to?: string | null
          email_sender_name?: string | null
          iban?: string | null
          ic_dph?: string | null
          ico?: string | null
          id?: string
          invoice_accent_color?: string
          invoice_language?: string | null
          invoice_vzhlad?: string | null
          invoice_footer?: string | null
          invoice_number_format?: string
          invoice_show_logo?: boolean
          invoice_show_stamp?: boolean
          stamp_url?: string | null
          locked_until?: string | null
          logo_url?: string | null
          module_employees?: boolean
          name: string
          odosielanie_overene?: boolean
          odosielanie_pozastavene?: boolean
          odosielanie_pozastavene_at?: string | null
          odosielanie_pozastavene_dovod?: string | null
          odovzdanie_automaticky?: boolean
          online_payments_enabled?: boolean
          phone?: string | null
          pohoda_banka?: string | null
          pohoda_ciselniky_nacitane_at?: string | null
          pohoda_clenenie_dph_doklady?: string | null
          pohoda_nacitat_ciselniky?: boolean
          pohoda_predkontacia_doklady?: string | null
          pohoda_clenenie_dph?: string | null
          pohoda_clenenie_dph_pdp?: string | null
          pohoda_clenenie_dph_prijata?: string | null
          pohoda_konektor_upozorneny_at?: string | null
          pohoda_odkaz_na_pdf?: boolean
          pohoda_pokladna?: string | null
          pohoda_posielat_adresar?: boolean
          pohoda_posielat_pohyby?: boolean
          pohoda_posielat_sklad?: boolean
          pohoda_posielat_zakazky?: boolean
          pohoda_posielat_banku?: boolean
          pohoda_predkontacia?: string | null
          pohoda_predkontacia_banka?: string | null
          pohoda_predkontacia_dobropis?: string | null
          pohoda_predkontacia_pokladna?: string | null
          pohoda_predkontacia_prijata?: string | null
          pohoda_predkontacia_rozuctovat?: string | null
          pohoda_predkontacia_samozdanenie_dan?: string | null
          pohoda_predkontacia_samozdanenie_odpocet?: string | null
          pohoda_predkontacia_zaloha?: string | null
          pohoda_predkontacie_oznaceni?: Json | null
          pohoda_sklad?: string | null
          preferred_accounting_system?: Database["public"]["Enums"]["accounting_system"]
          reminder_days_1?: number
          reminder_days_2?: number
          reminder_days_3?: number
          reminder_message_1?: string | null
          reminder_message_2?: string | null
          reminder_message_3?: string | null
          reminder_subject_1?: string | null
          reminder_subject_2?: string | null
          reminder_subject_3?: string | null
          reminders_enabled?: boolean
          street?: string | null
          suspended_at?: string | null
          suspended_reason?: string | null
          testovacia_pre?: string | null
          swift?: string | null
          uctovnik_email?: string | null
          updated_at?: string
          website?: string | null
          zip?: string | null
          vat_payer?: boolean
          vat_payer_do?: string | null
          vat_payer_od?: string | null
          vat_scheme?: string | null
          registergericht?: string | null
          handelsregister_nr?: string | null
          registracia_text?: string | null
          register_sud?: string | null
          register_oddiel?: string | null
          register_vlozka?: string | null
          geschaeftsfuehrer?: string | null
          dan_z_prijatej_platby?: boolean
          de_dauerfrist?: boolean
          de_ustva_obdobie?: string
          de_versteuerung?: string
          pohoda_blocky_agenda?: string
          pohoda_rad_prijate?: string | null
          pohoda_rad_doklady?: string | null
          pohoda_rad_pokladna?: string | null
          pohoda_rad_interne?: string | null
          pohoda_rad_samozdanenie?: string | null
          pohoda_stredisko?: string | null
          pohoda_odkaz_na_doklady?: boolean
          pohoda_polozky_blockov?: boolean
          schvalovanie_zapnute?: boolean
          schvalovanie_od?: string | null
          schvalovanie_agendy?: string[]
          schvalovanie_auto_pod?: number | null
          schvalovanie_odoslanie?: boolean
          mail_povoleni_odosielatelia?: string[]
          poznamky_sablony?: string[]
          pohoda_dobropis_kladny?: boolean
          pohoda_parovaci_symbol?: string
          pohoda_predkontacia_zaokruhlenie?: string | null
          qr_blocky_do_nespracovanych?: boolean
          povinne_polia_dokladu?: string[]
          auto_uctovanie_rezim?: string
          auto_uctovanie_limit?: number
          auto_uctovanie_od?: string
          kv_clenenie_faktura?: string | null
          kv_clenenie_prijata?: string | null
          kv_clenenie_doklady?: string | null
          pohoda_predkontacia_zaokruhlenie_plus?: string | null
          pohoda_predkontacia_zaokruhlenie_minus?: string | null
          pohoda_clenenie_dph_zaokruhlenie_plus?: string | null
          pohoda_clenenie_dph_zaokruhlenie_minus?: string | null
          kv_clenenie_zaokruhlenie_plus?: string | null
          kv_clenenie_zaokruhlenie_minus?: string | null
          invoice_intro_default?: string | null
          pohoda_ico_z_mena?: boolean
          mail_ukladat_bez_dokladu?: boolean
          efaktura_upozornenie_email?: boolean
          dph_auto_overenie?: boolean
          dph_overit_od?: string | null
          dph_overene_at?: string | null
        }
        Update: {
          kurz_de_zdroj?: string
          pohoda_clenenie_dph_prijata_pdp?: string | null
          uctovny_program?: string
          uctovanie_nastavenia?: Json
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          default_currency?: string
          dic?: string | null
          email?: string | null
          email_default_message?: string | null
          email_default_subject?: string | null
          email_reply_to?: string | null
          email_sender_name?: string | null
          iban?: string | null
          ic_dph?: string | null
          ico?: string | null
          id?: string
          invoice_accent_color?: string
          invoice_language?: string | null
          invoice_vzhlad?: string | null
          invoice_footer?: string | null
          invoice_number_format?: string
          invoice_show_logo?: boolean
          invoice_show_stamp?: boolean
          stamp_url?: string | null
          locked_until?: string | null
          logo_url?: string | null
          module_employees?: boolean
          name?: string
          odosielanie_overene?: boolean
          odosielanie_pozastavene?: boolean
          odosielanie_pozastavene_at?: string | null
          odosielanie_pozastavene_dovod?: string | null
          odovzdanie_automaticky?: boolean
          online_payments_enabled?: boolean
          phone?: string | null
          pohoda_banka?: string | null
          pohoda_ciselniky_nacitane_at?: string | null
          pohoda_clenenie_dph_doklady?: string | null
          pohoda_nacitat_ciselniky?: boolean
          pohoda_predkontacia_doklady?: string | null
          pohoda_clenenie_dph?: string | null
          pohoda_clenenie_dph_pdp?: string | null
          pohoda_clenenie_dph_prijata?: string | null
          pohoda_konektor_upozorneny_at?: string | null
          pohoda_odkaz_na_pdf?: boolean
          pohoda_pokladna?: string | null
          pohoda_posielat_adresar?: boolean
          pohoda_posielat_pohyby?: boolean
          pohoda_posielat_sklad?: boolean
          pohoda_posielat_zakazky?: boolean
          pohoda_posielat_banku?: boolean
          pohoda_predkontacia?: string | null
          pohoda_predkontacia_banka?: string | null
          pohoda_predkontacia_dobropis?: string | null
          pohoda_predkontacia_pokladna?: string | null
          pohoda_predkontacia_prijata?: string | null
          pohoda_predkontacia_rozuctovat?: string | null
          pohoda_predkontacia_samozdanenie_dan?: string | null
          pohoda_predkontacia_samozdanenie_odpocet?: string | null
          pohoda_predkontacia_zaloha?: string | null
          pohoda_predkontacie_oznaceni?: Json | null
          pohoda_sklad?: string | null
          preferred_accounting_system?: Database["public"]["Enums"]["accounting_system"]
          reminder_days_1?: number
          reminder_days_2?: number
          reminder_days_3?: number
          reminder_message_1?: string | null
          reminder_message_2?: string | null
          reminder_message_3?: string | null
          reminder_subject_1?: string | null
          reminder_subject_2?: string | null
          reminder_subject_3?: string | null
          reminders_enabled?: boolean
          street?: string | null
          suspended_at?: string | null
          suspended_reason?: string | null
          testovacia_pre?: string | null
          swift?: string | null
          uctovnik_email?: string | null
          updated_at?: string
          website?: string | null
          zip?: string | null
          vat_payer?: boolean
          vat_payer_do?: string | null
          vat_payer_od?: string | null
          vat_scheme?: string | null
          registergericht?: string | null
          handelsregister_nr?: string | null
          registracia_text?: string | null
          register_sud?: string | null
          register_oddiel?: string | null
          register_vlozka?: string | null
          geschaeftsfuehrer?: string | null
          dan_z_prijatej_platby?: boolean
          de_dauerfrist?: boolean
          de_ustva_obdobie?: string
          de_versteuerung?: string
          pohoda_blocky_agenda?: string
          pohoda_rad_prijate?: string | null
          pohoda_rad_doklady?: string | null
          pohoda_rad_pokladna?: string | null
          pohoda_rad_interne?: string | null
          pohoda_rad_samozdanenie?: string | null
          pohoda_stredisko?: string | null
          pohoda_odkaz_na_doklady?: boolean
          pohoda_polozky_blockov?: boolean
          schvalovanie_zapnute?: boolean
          schvalovanie_od?: string | null
          schvalovanie_agendy?: string[]
          schvalovanie_auto_pod?: number | null
          schvalovanie_odoslanie?: boolean
          mail_povoleni_odosielatelia?: string[]
          poznamky_sablony?: string[]
          pohoda_dobropis_kladny?: boolean
          pohoda_parovaci_symbol?: string
          pohoda_predkontacia_zaokruhlenie?: string | null
          qr_blocky_do_nespracovanych?: boolean
          povinne_polia_dokladu?: string[]
          auto_uctovanie_rezim?: string
          auto_uctovanie_limit?: number
          auto_uctovanie_od?: string
          kv_clenenie_faktura?: string | null
          kv_clenenie_prijata?: string | null
          kv_clenenie_doklady?: string | null
          pohoda_predkontacia_zaokruhlenie_plus?: string | null
          pohoda_predkontacia_zaokruhlenie_minus?: string | null
          pohoda_clenenie_dph_zaokruhlenie_plus?: string | null
          pohoda_clenenie_dph_zaokruhlenie_minus?: string | null
          kv_clenenie_zaokruhlenie_plus?: string | null
          kv_clenenie_zaokruhlenie_minus?: string | null
          invoice_intro_default?: string | null
          pohoda_ico_z_mena?: boolean
          mail_ukladat_bez_dokladu?: boolean
          efaktura_upozornenie_email?: boolean
          dph_auto_overenie?: boolean
          dph_overit_od?: string | null
          dph_overene_at?: string | null
        }
        Relationships: []
      }
      company_cache: {
        Row: {
          data: Json | null
          fetched_at: string
          ico: string
          raw: Json | null
          region: string
          status: string
          updated_at: string
        }
        Insert: {
          data?: Json | null
          fetched_at?: string
          ico: string
          raw?: Json | null
          region?: string
          status: string
          updated_at?: string
        }
        Update: {
          data?: Json | null
          fetched_at?: string
          ico?: string
          raw?: Json | null
          region?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      company_invitations: {
        Row: {
          accepted_at: string | null
          accepted_user_id: string | null
          company_id: string
          permissions: Json
          created_at: string
          declined_at: string | null
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          role: Database["public"]["Enums"]["company_role"]
          token: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_user_id?: string | null
          company_id: string
          permissions?: Json
          created_at?: string
          declined_at?: string | null
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["company_role"]
          token: string
        }
        Update: {
          accepted_at?: string | null
          accepted_user_id?: string | null
          company_id?: string
          permissions?: Json
          created_at?: string
          declined_at?: string | null
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["company_role"]
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_invitations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_lookup_logs: {
        Row: {
          cached: boolean
          company_id: string | null
          created_at: string
          duration_ms: number | null
          error_message: string | null
          ico: string
          id: string
          mapped_company_name: string | null
          mapped_dic: string | null
          mapped_ic_dph: string | null
          provider: string
          raw_response: Json | null
          status: string
          user_id: string | null
        }
        Insert: {
          cached?: boolean
          company_id?: string | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          ico: string
          id?: string
          mapped_company_name?: string | null
          mapped_dic?: string | null
          mapped_ic_dph?: string | null
          provider: string
          raw_response?: Json | null
          status: string
          user_id?: string | null
        }
        Update: {
          cached?: boolean
          company_id?: string | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          ico?: string
          id?: string
          mapped_company_name?: string | null
          mapped_dic?: string | null
          mapped_ic_dph?: string | null
          provider?: string
          raw_response?: Json | null
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_lookup_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_payment_providers: {
        Row: {
          client_id: string | null
          company_id: string
          connected_at: string | null
          created_at: string
          enabled: boolean
          encrypted_client_secret: string | null
          goid: string | null
          id: string
          last_test_at: string | null
          last_test_error: string | null
          last_test_ok: boolean | null
          provider: string
          sandbox_mode: boolean
          updated_at: string
          webhook_secret: string | null
        }
        Insert: {
          client_id?: string | null
          company_id: string
          connected_at?: string | null
          created_at?: string
          enabled?: boolean
          encrypted_client_secret?: string | null
          goid?: string | null
          id?: string
          last_test_at?: string | null
          last_test_error?: string | null
          last_test_ok?: boolean | null
          provider?: string
          sandbox_mode?: boolean
          updated_at?: string
          webhook_secret?: string | null
        }
        Update: {
          client_id?: string | null
          company_id?: string
          connected_at?: string | null
          created_at?: string
          enabled?: boolean
          encrypted_client_secret?: string | null
          goid?: string | null
          id?: string
          last_test_at?: string | null
          last_test_error?: string | null
          last_test_ok?: boolean | null
          provider?: string
          sandbox_mode?: boolean
          updated_at?: string
          webhook_secret?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_payment_providers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_users: {
        Row: {
          company_id: string
          permissions: Json
          created_at: string
          id: string
          role: Database["public"]["Enums"]["company_role"]
          user_id: string
          schvalovanie_prava: Json | null
          cislo_zamestnanca: string | null
          telefon: string | null
          predvolena_zakazka_id: string | null
          podpora_pristup_id: string | null
        }
        Insert: {
          company_id: string
          permissions?: Json
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["company_role"]
          user_id: string
          schvalovanie_prava?: Json | null
          cislo_zamestnanca?: string | null
          telefon?: string | null
          predvolena_zakazka_id?: string | null
          podpora_pristup_id?: string | null
        }
        Update: {
          company_id?: string
          permissions?: Json
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["company_role"]
          user_id?: string
          schvalovanie_prava?: Json | null
          cislo_zamestnanca?: string | null
          telefon?: string | null
          predvolena_zakazka_id?: string | null
          podpora_pristup_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_users_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          dalsie_emaily: Json
          city: string | null
          samofakturacia_od: string | null
          samofakturacia_do: string | null
          samofakturacia_dohoda: string | null
          company_id: string
          contact_person: string | null
          country: string | null
          created_at: string
          default_job_id: string | null
          deleted_at: string | null
          dic: string | null
          discount_percent: number | null
          dodavatel: boolean
          iban: string | null
          leitweg_id: string | null
          odberatel: boolean
          swift: string | null
          email: string | null
          external_id: string | null
          ic_dph: string | null
          ico: string | null
          invoice_language: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          price_group_id: string | null
          street: string | null
          updated_at: string
          zip: string | null
          vies_platne: boolean | null
          vies_overene_at: string | null
          peppol_id: string | null
          efaktura_stav: string | null
          efaktura_poskytovatel: string | null
          efaktura_overene_at: string | null
          typ: string
          povinne_cislo_objednavky: boolean
        }
        Insert: {
          dalsie_emaily?: Json
          city?: string | null
          samofakturacia_od?: string | null
          samofakturacia_do?: string | null
          samofakturacia_dohoda?: string | null
          company_id: string
          contact_person?: string | null
          country?: string | null
          created_at?: string
          default_job_id?: string | null
          deleted_at?: string | null
          dic?: string | null
          discount_percent?: number | null
          dodavatel?: boolean
          iban?: string | null
          leitweg_id?: string | null
          odberatel?: boolean
          swift?: string | null
          email?: string | null
          external_id?: string | null
          ic_dph?: string | null
          ico?: string | null
          invoice_language?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          price_group_id?: string | null
          street?: string | null
          updated_at?: string
          zip?: string | null
          vies_platne?: boolean | null
          vies_overene_at?: string | null
          peppol_id?: string | null
          efaktura_stav?: string | null
          efaktura_poskytovatel?: string | null
          efaktura_overene_at?: string | null
          typ?: string
          povinne_cislo_objednavky?: boolean
        }
        Update: {
          dalsie_emaily?: Json
          city?: string | null
          samofakturacia_od?: string | null
          samofakturacia_do?: string | null
          samofakturacia_dohoda?: string | null
          company_id?: string
          contact_person?: string | null
          country?: string | null
          created_at?: string
          default_job_id?: string | null
          deleted_at?: string | null
          dic?: string | null
          discount_percent?: number | null
          dodavatel?: boolean
          iban?: string | null
          leitweg_id?: string | null
          odberatel?: boolean
          swift?: string | null
          email?: string | null
          external_id?: string | null
          ic_dph?: string | null
          ico?: string | null
          invoice_language?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          price_group_id?: string | null
          street?: string | null
          updated_at?: string
          zip?: string | null
          vies_platne?: boolean | null
          vies_overene_at?: string | null
          peppol_id?: string | null
          efaktura_stav?: string | null
          efaktura_poskytovatel?: string | null
          efaktura_overene_at?: string | null
          typ?: string
          povinne_cislo_objednavky?: boolean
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
            foreignKeyName: "customers_default_job_id_fkey"
            columns: ["default_job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_price_group_id_fkey"
            columns: ["price_group_id"]
            isOneToOne: false
            referencedRelation: "price_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      denny_suhrn_odoslane: {
        Row: {
          created_at: string
          den: string
          firmy: string[]
          odoslane_at: string | null
          pocty: Json
          resend_id: string | null
          stav: string
          user_id: string
        }
        Insert: {
          created_at?: string
          den: string
          firmy?: string[]
          odoslane_at?: string | null
          pocty?: Json
          resend_id?: string | null
          stav?: string
          user_id: string
        }
        Update: {
          created_at?: string
          den?: string
          firmy?: string[]
          odoslane_at?: string | null
          pocty?: Json
          resend_id?: string | null
          stav?: string
          user_id?: string
        }
        Relationships: []
      }
      delivery_parse_jobs: {
        Row: {
          company_id: string
          created_at: string
          error_message: string | null
          id: string
          mime_type: string | null
          result: Json | null
          status: string
          storage_path: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          error_message?: string | null
          id?: string
          mime_type?: string | null
          result?: Json | null
          status?: string
          storage_path: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          error_message?: string | null
          id?: string
          mime_type?: string | null
          result?: Json | null
          status?: string
          storage_path?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_parse_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      doklad_navyky: {
        Row: {
          company_id: string
          created_at: string
          druh: string
          kluc_dodavatela: string
          naposledy: string
          nazov_dodavatela: string | null
          pocet: number
          polia: Json
          updated_by: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          druh: string
          kluc_dodavatela: string
          naposledy?: string
          nazov_dodavatela?: string | null
          pocet?: number
          polia?: Json
          updated_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          druh?: string
          kluc_dodavatela?: string
          naposledy?: string
          nazov_dodavatela?: string | null
          pocet?: number
          polia?: Json
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "doklad_navyky_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      efaktura_aktivacia_pozvanky: {
        Row: {
          company_id: string
          created_at: string
          email: string
          email_chyba: string | null
          email_odoslany_at: string | null
          expires_at: string
          hotovo_at: string | null
          id: string
          invited_by: string | null
          otvorena_at: string | null
          token: string
          zrusena_at: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          email: string
          email_chyba?: string | null
          email_odoslany_at?: string | null
          expires_at?: string
          hotovo_at?: string | null
          id?: string
          invited_by?: string | null
          otvorena_at?: string | null
          token: string
          zrusena_at?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          email?: string
          email_chyba?: string | null
          email_odoslany_at?: string | null
          expires_at?: string
          hotovo_at?: string | null
          id?: string
          invited_by?: string | null
          otvorena_at?: string | null
          token?: string
          zrusena_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "efaktura_aktivacia_pozvanky_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      efaktura_deliveries: {
        Row: {
          attempt_count: number
          channel: Database["public"]["Enums"]["efaktura_channel"]
          company_id: string
          created_at: string
          delivered_at: string | null
          document_id: string
          error_code: string | null
          error_message: string | null
          id: string
          provider: string | null
          provider_message_id: string | null
          raw_response: Json | null
          recipient_endpoint: string | null
          recipient_participant_id: string | null
          recipient_scheme: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["efaktura_delivery_status"]
          updated_at: string
        }
        Insert: {
          attempt_count?: number
          channel: Database["public"]["Enums"]["efaktura_channel"]
          company_id: string
          created_at?: string
          delivered_at?: string | null
          document_id: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          provider?: string | null
          provider_message_id?: string | null
          raw_response?: Json | null
          recipient_endpoint?: string | null
          recipient_participant_id?: string | null
          recipient_scheme?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["efaktura_delivery_status"]
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          channel?: Database["public"]["Enums"]["efaktura_channel"]
          company_id?: string
          created_at?: string
          delivered_at?: string | null
          document_id?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          provider?: string | null
          provider_message_id?: string | null
          raw_response?: Json | null
          recipient_endpoint?: string | null
          recipient_participant_id?: string | null
          recipient_scheme?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["efaktura_delivery_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "efaktura_deliveries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "efaktura_deliveries_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "efaktura_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      efaktura_documents: {
        Row: {
          company_id: string
          created_at: string
          currency: string
          customization_id: string | null
          document_number: string | null
          format: Database["public"]["Enums"]["efaktura_doc_format"]
          generated_at: string | null
          id: string
          invoice_id: string | null
          issue_date: string | null
          payload_hash: string | null
          profile_id: string | null
          purchase_invoice_id: string | null
          schema_version: string
          status: Database["public"]["Enums"]["efaktura_doc_status"]
          total: number | null
          updated_at: string
          validation_errors: Json
          xml_payload: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          currency?: string
          customization_id?: string | null
          document_number?: string | null
          format?: Database["public"]["Enums"]["efaktura_doc_format"]
          generated_at?: string | null
          id?: string
          invoice_id?: string | null
          issue_date?: string | null
          payload_hash?: string | null
          profile_id?: string | null
          purchase_invoice_id?: string | null
          schema_version?: string
          status?: Database["public"]["Enums"]["efaktura_doc_status"]
          total?: number | null
          updated_at?: string
          validation_errors?: Json
          xml_payload?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          currency?: string
          customization_id?: string | null
          document_number?: string | null
          format?: Database["public"]["Enums"]["efaktura_doc_format"]
          generated_at?: string | null
          id?: string
          invoice_id?: string | null
          issue_date?: string | null
          payload_hash?: string | null
          profile_id?: string | null
          purchase_invoice_id?: string | null
          schema_version?: string
          status?: Database["public"]["Enums"]["efaktura_doc_status"]
          total?: number | null
          updated_at?: string
          validation_errors?: Json
          xml_payload?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "efaktura_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "efaktura_documents_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      efaktura_interest_signups: {
        Row: {
          company_id: string | null
          created_at: string
          email: string
          id: string
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          email: string
          id?: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          email?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "efaktura_interest_signups_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      efaktura_oznam: {
        Row: {
          accountant_invited_at: string | null
          company_id: string
          created_at: string
          cta_clicked: boolean
          cta_clicked_at: string | null
          dismissed_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          accountant_invited_at?: string | null
          company_id: string
          created_at?: string
          cta_clicked?: boolean
          cta_clicked_at?: string | null
          dismissed_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          accountant_invited_at?: string | null
          company_id?: string
          created_at?: string
          cta_clicked?: boolean
          cta_clicked_at?: string | null
          dismissed_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "efaktura_oznam_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      efaktura_profiles: {
        Row: {
          activated_at: string | null
          company_id: string
          created_at: string
          default_document_format: Database["public"]["Enums"]["efaktura_doc_format"]
          digitalny_postar_id: string | null
          enabled: boolean
          epostak_firm_id: string | null
          id: string
          notes: string | null
          peppol_endpoint_url: string | null
          peppol_participant_id: string | null
          peppol_provider: string | null
          peppol_scheme: string | null
          preferred_channel: Database["public"]["Enums"]["efaktura_channel"]
          prijem_poskytovatel: string | null
          readiness_checked_at: string | null
          readiness_details: Json
          readiness_score: number
          rezim: string
          test_mode: boolean
          updated_at: string
          prijem_ciel: string
          prijem_stav_id: string | null
          prijem_automaticky: boolean
          prijem_otvorit: boolean
        }
        Insert: {
          activated_at?: string | null
          company_id: string
          created_at?: string
          default_document_format?: Database["public"]["Enums"]["efaktura_doc_format"]
          digitalny_postar_id?: string | null
          enabled?: boolean
          epostak_firm_id?: string | null
          id?: string
          notes?: string | null
          peppol_endpoint_url?: string | null
          peppol_participant_id?: string | null
          peppol_provider?: string | null
          peppol_scheme?: string | null
          preferred_channel?: Database["public"]["Enums"]["efaktura_channel"]
          prijem_poskytovatel?: string | null
          readiness_checked_at?: string | null
          readiness_details?: Json
          readiness_score?: number
          rezim?: string
          test_mode?: boolean
          updated_at?: string
          prijem_ciel?: string
          prijem_stav_id?: string | null
          prijem_automaticky?: boolean
          prijem_otvorit?: boolean
        }
        Update: {
          activated_at?: string | null
          company_id?: string
          created_at?: string
          default_document_format?: Database["public"]["Enums"]["efaktura_doc_format"]
          digitalny_postar_id?: string | null
          enabled?: boolean
          epostak_firm_id?: string | null
          id?: string
          notes?: string | null
          peppol_endpoint_url?: string | null
          peppol_participant_id?: string | null
          peppol_provider?: string | null
          peppol_scheme?: string | null
          preferred_channel?: Database["public"]["Enums"]["efaktura_channel"]
          prijem_poskytovatel?: string | null
          readiness_checked_at?: string | null
          readiness_details?: Json
          readiness_score?: number
          rezim?: string
          test_mode?: boolean
          updated_at?: string
          prijem_ciel?: string
          prijem_stav_id?: string | null
          prijem_automaticky?: boolean
          prijem_otvorit?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "efaktura_profiles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      efaktura_received_documents: {
        Row: {
          channel: Database["public"]["Enums"]["efaktura_channel"]
          company_id: string
          created_at: string
          currency: string | null
          document_number: string | null
          due_date: string | null
          format: Database["public"]["Enums"]["efaktura_doc_format"] | null
          id: string
          issue_date: string | null
          matched_supplier_invoice_id: string | null
          parse_errors: Json
          parsed_data: Json
          processed_at: string | null
          received_at: string
          sender_name: string | null
          sender_participant_id: string | null
          sender_scheme: string | null
          sender_vat_id: string | null
          status: Database["public"]["Enums"]["efaktura_received_status"]
          total: number | null
          updated_at: string
          vat_total: number | null
          xml_payload: string | null
          kontrola_vysledok: Json | null
          kontrola_chyby: number | null
          kontrola_varovania: number | null
          skontrolovane_at: string | null
          upozornenie_odoslane_at: string | null
          nespracovany_id: string | null
          zaevidovanie_at: string | null
        }
        Insert: {
          channel?: Database["public"]["Enums"]["efaktura_channel"]
          company_id: string
          created_at?: string
          currency?: string | null
          document_number?: string | null
          due_date?: string | null
          format?: Database["public"]["Enums"]["efaktura_doc_format"] | null
          id?: string
          issue_date?: string | null
          matched_supplier_invoice_id?: string | null
          parse_errors?: Json
          parsed_data?: Json
          processed_at?: string | null
          received_at?: string
          sender_name?: string | null
          sender_participant_id?: string | null
          sender_scheme?: string | null
          sender_vat_id?: string | null
          status?: Database["public"]["Enums"]["efaktura_received_status"]
          total?: number | null
          updated_at?: string
          vat_total?: number | null
          xml_payload?: string | null
          kontrola_vysledok?: Json | null
          kontrola_chyby?: number | null
          kontrola_varovania?: number | null
          skontrolovane_at?: string | null
          upozornenie_odoslane_at?: string | null
          nespracovany_id?: string | null
          zaevidovanie_at?: string | null
        }
        Update: {
          channel?: Database["public"]["Enums"]["efaktura_channel"]
          company_id?: string
          created_at?: string
          currency?: string | null
          document_number?: string | null
          due_date?: string | null
          format?: Database["public"]["Enums"]["efaktura_doc_format"] | null
          id?: string
          issue_date?: string | null
          matched_supplier_invoice_id?: string | null
          parse_errors?: Json
          parsed_data?: Json
          processed_at?: string | null
          received_at?: string
          sender_name?: string | null
          sender_participant_id?: string | null
          sender_scheme?: string | null
          sender_vat_id?: string | null
          status?: Database["public"]["Enums"]["efaktura_received_status"]
          total?: number | null
          updated_at?: string
          vat_total?: number | null
          xml_payload?: string | null
          kontrola_vysledok?: Json | null
          kontrola_chyby?: number | null
          kontrola_varovania?: number | null
          skontrolovane_at?: string | null
          upozornenie_odoslane_at?: string | null
          nespracovany_id?: string | null
          zaevidovanie_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "efaktura_received_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "efaktura_received_documents_matched_supplier_invoice_id_fkey"
            columns: ["matched_supplier_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      email_templates: {
        Row: {
          body: string
          company_id: string
          created_at: string
          id: string
          subject: string
          template_type: string
          updated_at: string
        }
        Insert: {
          body?: string
          company_id: string
          created_at?: string
          id?: string
          subject?: string
          template_type: string
          updated_at?: string
        }
        Update: {
          body?: string
          company_id?: string
          created_at?: string
          id?: string
          subject?: string
          template_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_templates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_absences: {
        Row: {
          company_id: string
          created_at: string
          date_from: string
          date_to: string
          days: number | null
          employee_id: string
          hours: number | null
          id: string
          kind: string
          note: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          date_from: string
          date_to: string
          days?: number | null
          employee_id: string
          hours?: number | null
          id?: string
          kind: string
          note?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          date_from?: string
          date_to?: string
          days?: number | null
          employee_id?: string
          hours?: number | null
          id?: string
          kind?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_absences_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_absences_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_access_log: {
        Row: {
          action: string
          company_id: string
          created_at: string
          employee_id: string | null
          id: number
          user_id: string | null
        }
        Insert: {
          action: string
          company_id: string
          created_at?: string
          employee_id?: string | null
          id?: never
          user_id?: string | null
        }
        Update: {
          action?: string
          company_id?: string
          created_at?: string
          employee_id?: string | null
          id?: never
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_access_log_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_access_log_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_attendance: {
        Row: {
          break_minutes: number
          company_id: string
          created_at: string
          employee_id: string
          hours: number | null
          id: string
          kind: string
          note: string | null
          time_from: string | null
          time_to: string | null
          work_date: string
        }
        Insert: {
          break_minutes?: number
          company_id: string
          created_at?: string
          employee_id: string
          hours?: number | null
          id?: string
          kind?: string
          note?: string | null
          time_from?: string | null
          time_to?: string | null
          work_date: string
        }
        Update: {
          break_minutes?: number
          company_id?: string
          created_at?: string
          employee_id?: string
          hours?: number | null
          id?: string
          kind?: string
          note?: string | null
          time_from?: string | null
          time_to?: string | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_attendance_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_attendance_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_contracts: {
        Row: {
          company_id: string
          created_at: string
          currency: string
          employee_id: string
          end_date: string | null
          ended_at: string | null
          id: string
          kind: string
          note: string | null
          number: string | null
          position: string | null
          probation_end: string | null
          salary: number | null
          salary_period: string | null
          signed_at: string | null
          start_date: string
          status: string
          termination_reason: string | null
          updated_at: string
          weekly_hours: number | null
          workplace: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          currency?: string
          employee_id: string
          end_date?: string | null
          ended_at?: string | null
          id?: string
          kind: string
          note?: string | null
          number?: string | null
          position?: string | null
          probation_end?: string | null
          salary?: number | null
          salary_period?: string | null
          signed_at?: string | null
          start_date: string
          status?: string
          termination_reason?: string | null
          updated_at?: string
          weekly_hours?: number | null
          workplace?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          currency?: string
          employee_id?: string
          end_date?: string | null
          ended_at?: string | null
          id?: string
          kind?: string
          note?: string | null
          number?: string | null
          position?: string | null
          probation_end?: string | null
          salary?: number | null
          salary_period?: string | null
          signed_at?: string | null
          start_date?: string
          status?: string
          termination_reason?: string | null
          updated_at?: string
          weekly_hours?: number | null
          workplace?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_contracts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_contracts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_doc_templates: {
        Row: {
          body: string
          company_id: string
          id: string
          key: string
          title: string
          updated_at: string
        }
        Insert: {
          body: string
          company_id: string
          id?: string
          key: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          company_id?: string
          id?: string
          key?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_doc_templates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_documents: {
        Row: {
          company_id: string
          contract_id: string | null
          created_at: string
          created_by: string | null
          employee_id: string
          file_mime: string | null
          file_path: string
          file_size: number | null
          id: string
          kind: string
          template_key: string | null
          title: string
        }
        Insert: {
          company_id: string
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          employee_id: string
          file_mime?: string | null
          file_path: string
          file_size?: number | null
          id?: string
          kind?: string
          template_key?: string | null
          title: string
        }
        Update: {
          company_id?: string
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string
          file_mime?: string | null
          file_path?: string
          file_size?: number | null
          id?: string
          kind?: string
          template_key?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_documents_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "employee_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_documents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_reminder_log: {
        Row: {
          company_id: string
          due_date: string
          employee_id: string
          id: number
          kind: string
          sent_at: string
        }
        Insert: {
          company_id: string
          due_date: string
          employee_id: string
          id?: never
          kind: string
          sent_at?: string
        }
        Update: {
          company_id?: string
          due_date?: string
          employee_id?: string
          id?: never
          kind?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_reminder_log_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_reminder_log_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          birth_date: string | null
          birth_place: string | null
          bozp_training_due: string | null
          city: string | null
          company_id: string
          country: string | null
          created_at: string
          created_by: string | null
          department: string | null
          email: string | null
          end_date: string | null
          first_name: string
          health_insurer: string | null
          iban: string | null
          id: string
          last_name: string
          medical_check_due: string | null
          nationality: string | null
          note: string | null
          op_cislo_enc: string | null
          phone: string | null
          position: string | null
          rodne_cislo_enc: string | null
          sp_deregistered_at: string | null
          sp_registered_at: string | null
          start_date: string | null
          status: string
          street: string | null
          title_after: string | null
          title_before: string | null
          updated_at: string
          zip: string | null
          zp_deregistered_at: string | null
          zp_registered_at: string | null
        }
        Insert: {
          birth_date?: string | null
          birth_place?: string | null
          bozp_training_due?: string | null
          city?: string | null
          company_id: string
          country?: string | null
          created_at?: string
          created_by?: string | null
          department?: string | null
          email?: string | null
          end_date?: string | null
          first_name: string
          health_insurer?: string | null
          iban?: string | null
          id?: string
          last_name: string
          medical_check_due?: string | null
          nationality?: string | null
          note?: string | null
          op_cislo_enc?: string | null
          phone?: string | null
          position?: string | null
          rodne_cislo_enc?: string | null
          sp_deregistered_at?: string | null
          sp_registered_at?: string | null
          start_date?: string | null
          status?: string
          street?: string | null
          title_after?: string | null
          title_before?: string | null
          updated_at?: string
          zip?: string | null
          zp_deregistered_at?: string | null
          zp_registered_at?: string | null
        }
        Update: {
          birth_date?: string | null
          birth_place?: string | null
          bozp_training_due?: string | null
          city?: string | null
          company_id?: string
          country?: string | null
          created_at?: string
          created_by?: string | null
          department?: string | null
          email?: string | null
          end_date?: string | null
          first_name?: string
          health_insurer?: string | null
          iban?: string | null
          id?: string
          last_name?: string
          medical_check_due?: string | null
          nationality?: string | null
          note?: string | null
          op_cislo_enc?: string | null
          phone?: string | null
          position?: string | null
          rodne_cislo_enc?: string | null
          sp_deregistered_at?: string | null
          sp_registered_at?: string | null
          start_date?: string | null
          status?: string
          street?: string | null
          title_after?: string | null
          title_before?: string | null
          updated_at?: string
          zip?: string | null
          zp_deregistered_at?: string | null
          zp_registered_at?: string | null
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
      exchange_rates: {
        Row: {
          created_at: string
          den: string
          kurz: number
          mena: string
        }
        Insert: {
          created_at?: string
          den: string
          kurz: number
          mena: string
        }
        Update: {
          created_at?: string
          den?: string
          kurz?: number
          mena?: string
        }
        Relationships: []
      }
      kurzy_bmf: {
        Row: {
          kurz: number
          mena: string
          mesiac: string
        }
        Insert: {
          kurz: number
          mena: string
          mesiac: string
        }
        Update: {
          kurz?: number
          mena?: string
          mesiac?: string
        }
        Relationships: []
      }
      expense_documents: {
        Row: {
          subor_hash: string | null
          pokladna_id: string | null
          nahrane_at: string | null
          naposledy_zauctoval: string | null
          naposledy_zauctovane_at: string | null
          processed_at: string | null
          processed_by: string | null
          mimo_pokladne: boolean
          ai_raw: Json | null
          category: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency: string
          document_number: string | null
          duplicita_potvrdena: boolean
          export_job_id: string | null
          exported_at: string | null
          file_mime: string | null
          file_path: string | null
          file_size: number | null
          id: string
          issue_date: string | null
          items: Json | null
          net_amount: number | null
          note: string | null
          payment_method: string
          pohoda_cislo: string | null
          qr_raw: string | null
          source: string
          status: string
          supplier_ic_dph: string | null
          supplier_ico: string | null
          supplier_name: string | null
          total_amount: number | null
          updated_at: string
          vat_amount: number | null
          vat_breakdown: Json | null
          vat_rate: number | null
          odpocet: boolean
          rozuctovanie: Json | null
          pohoda_predkontacia: string | null
          pohoda_clenenie_dph: string | null
          kv_clenenie: string | null
          job_id: string | null
          stredisko: string | null
          cinnost: string | null
          pohoda_rad: string | null
          int_poznamka: string | null
          pdf_token: string | null
          pohoda_pokladna: string | null
          locked_at: string | null
          locked_by: string | null
          predmet_mailu: string | null
          stitky: string[]
          pravidlo_id: string | null
          inbox_message_id: string | null
          vyuctovanie_id: string | null
          pohoda_verzia: number
          vehicle_id: string | null
          zauctovane_at: string | null
          zauctoval: string | null
          zauctovanie_zdroj: string | null
          zauctovanie_istota: number | null
          auto_uctovanie_navrh: Json | null
          auto_uctovanie_at: string | null
          doklado_id: string | null
          external_id: string | null
          odosielatel_mailu: string | null
          stav_id: string | null
          komentar: string | null
          prvy_export_at: string | null
          pocet_exportov: number
          export_cesta: string | null
          vratene_z_pohody_at: string | null
          oprava_zauctovania_at: string | null
          oprava_zauctovania_povodne: Json | null
          exchange_rate: number | null
          exchange_rate_date: string | null
          exchange_rate_source: string | null
          supplier_dic: string | null
          supplier_street: string | null
          supplier_city: string | null
          supplier_zip: string | null
          supplier_country: string | null
          rucne_upravene_at: string | null
          rucne_upravil: string | null
          na_kontrolu_at: string | null
          na_kontrolu_dovod: string | null
          clenenie_zdroj: string | null
          kv_zdroj: string | null
          clenenie_auto_at: string | null
          rozpis_dph_potvrdeny: Json | null
          dph_rucna_odchylka: number | null
          dph_rucne_potvrdene_at: string | null
          dph_rucne_potvrdil: string | null
        }
        Insert: {
          subor_hash?: string | null
          pokladna_id?: string | null
          nahrane_at?: string | null
          naposledy_zauctoval?: string | null
          naposledy_zauctovane_at?: string | null
          processed_at?: string | null
          processed_by?: string | null
          mimo_pokladne?: boolean
          ai_raw?: Json | null
          category?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency?: string
          document_number?: string | null
          duplicita_potvrdena?: boolean
          export_job_id?: string | null
          exported_at?: string | null
          file_mime?: string | null
          file_path?: string | null
          file_size?: number | null
          id?: string
          issue_date?: string | null
          items?: Json | null
          net_amount?: number | null
          note?: string | null
          payment_method?: string
          pohoda_cislo?: string | null
          qr_raw?: string | null
          source?: string
          status?: string
          supplier_ic_dph?: string | null
          supplier_ico?: string | null
          supplier_name?: string | null
          total_amount?: number | null
          updated_at?: string
          vat_amount?: number | null
          vat_breakdown?: Json | null
          vat_rate?: number | null
          odpocet?: boolean
          rozuctovanie?: Json | null
          pohoda_predkontacia?: string | null
          pohoda_clenenie_dph?: string | null
          kv_clenenie?: string | null
          job_id?: string | null
          stredisko?: string | null
          cinnost?: string | null
          pohoda_rad?: string | null
          int_poznamka?: string | null
          pdf_token?: string | null
          pohoda_pokladna?: string | null
          locked_at?: string | null
          locked_by?: string | null
          predmet_mailu?: string | null
          stitky?: string[]
          pravidlo_id?: string | null
          inbox_message_id?: string | null
          vyuctovanie_id?: string | null
          pohoda_verzia?: number
          vehicle_id?: string | null
          zauctovane_at?: string | null
          zauctoval?: string | null
          zauctovanie_zdroj?: string | null
          zauctovanie_istota?: number | null
          auto_uctovanie_navrh?: Json | null
          auto_uctovanie_at?: string | null
          doklado_id?: string | null
          external_id?: string | null
          odosielatel_mailu?: string | null
          stav_id?: string | null
          komentar?: string | null
          prvy_export_at?: string | null
          pocet_exportov?: number
          export_cesta?: string | null
          vratene_z_pohody_at?: string | null
          oprava_zauctovania_at?: string | null
          oprava_zauctovania_povodne?: Json | null
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          supplier_dic?: string | null
          supplier_street?: string | null
          supplier_city?: string | null
          supplier_zip?: string | null
          supplier_country?: string | null
          rucne_upravene_at?: string | null
          rucne_upravil?: string | null
          na_kontrolu_at?: string | null
          na_kontrolu_dovod?: string | null
          clenenie_zdroj?: string | null
          kv_zdroj?: string | null
          clenenie_auto_at?: string | null
          rozpis_dph_potvrdeny?: Json | null
          dph_rucna_odchylka?: number | null
          dph_rucne_potvrdene_at?: string | null
          dph_rucne_potvrdil?: string | null
        }
        Update: {
          subor_hash?: string | null
          pokladna_id?: string | null
          nahrane_at?: string | null
          naposledy_zauctoval?: string | null
          naposledy_zauctovane_at?: string | null
          processed_at?: string | null
          processed_by?: string | null
          mimo_pokladne?: boolean
          ai_raw?: Json | null
          category?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          document_number?: string | null
          duplicita_potvrdena?: boolean
          export_job_id?: string | null
          exported_at?: string | null
          file_mime?: string | null
          file_path?: string | null
          file_size?: number | null
          id?: string
          issue_date?: string | null
          items?: Json | null
          net_amount?: number | null
          note?: string | null
          payment_method?: string
          pohoda_cislo?: string | null
          qr_raw?: string | null
          source?: string
          status?: string
          supplier_ic_dph?: string | null
          supplier_ico?: string | null
          supplier_name?: string | null
          total_amount?: number | null
          updated_at?: string
          vat_amount?: number | null
          vat_breakdown?: Json | null
          vat_rate?: number | null
          odpocet?: boolean
          rozuctovanie?: Json | null
          pohoda_predkontacia?: string | null
          pohoda_clenenie_dph?: string | null
          kv_clenenie?: string | null
          job_id?: string | null
          stredisko?: string | null
          cinnost?: string | null
          pohoda_rad?: string | null
          int_poznamka?: string | null
          pdf_token?: string | null
          pohoda_pokladna?: string | null
          locked_at?: string | null
          locked_by?: string | null
          predmet_mailu?: string | null
          stitky?: string[]
          pravidlo_id?: string | null
          inbox_message_id?: string | null
          vyuctovanie_id?: string | null
          pohoda_verzia?: number
          vehicle_id?: string | null
          zauctovane_at?: string | null
          zauctoval?: string | null
          zauctovanie_zdroj?: string | null
          zauctovanie_istota?: number | null
          auto_uctovanie_navrh?: Json | null
          auto_uctovanie_at?: string | null
          doklado_id?: string | null
          external_id?: string | null
          odosielatel_mailu?: string | null
          stav_id?: string | null
          komentar?: string | null
          prvy_export_at?: string | null
          pocet_exportov?: number
          export_cesta?: string | null
          vratene_z_pohody_at?: string | null
          oprava_zauctovania_at?: string | null
          oprava_zauctovania_povodne?: Json | null
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          supplier_dic?: string | null
          supplier_street?: string | null
          supplier_city?: string | null
          supplier_zip?: string | null
          supplier_country?: string | null
          rucne_upravene_at?: string | null
          rucne_upravil?: string | null
          na_kontrolu_at?: string | null
          na_kontrolu_dovod?: string | null
          clenenie_zdroj?: string | null
          kv_zdroj?: string | null
          clenenie_auto_at?: string | null
          rozpis_dph_potvrdeny?: Json | null
          dph_rucna_odchylka?: number | null
          dph_rucne_potvrdene_at?: string | null
          dph_rucne_potvrdil?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expense_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_fs_overenie: {
        Row: {
          expense_id: string
          company_id: string
          uid: string
          stav: string
          overene_at: string
          rozdiel: Json | null
          fs: Json | null
          dovod: string | null
          pokusy: number
        }
        Insert: {
          expense_id: string
          company_id: string
          uid: string
          stav: string
          overene_at?: string
          rozdiel?: Json | null
          fs?: Json | null
          dovod?: string | null
          pokusy?: number
        }
        Update: {
          expense_id?: string
          company_id?: string
          uid?: string
          stav?: string
          overene_at?: string
          rozdiel?: Json | null
          fs?: Json | null
          dovod?: string | null
          pokusy?: number
        }
        Relationships: [
          {
            foreignKeyName: "expense_fs_overenie_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: true
            referencedRelation: "expense_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_fs_overenie_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      export_jobs: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          date_from: string | null
          date_to: string | null
          error: string | null
          file_content: string | null
          file_name: string | null
          format: string
          id: string
          invoice_count: number
          status: string
          target_system: Database["public"]["Enums"]["accounting_system"]
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          date_from?: string | null
          date_to?: string | null
          error?: string | null
          file_content?: string | null
          file_name?: string | null
          format: string
          id?: string
          invoice_count?: number
          status?: string
          target_system?: Database["public"]["Enums"]["accounting_system"]
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          date_from?: string | null
          date_to?: string | null
          error?: string | null
          file_content?: string | null
          file_name?: string | null
          format?: string
          id?: string
          invoice_count?: number
          status?: string
          target_system?: Database["public"]["Enums"]["accounting_system"]
        }
        Relationships: [
          {
            foreignKeyName: "export_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      export_logs: {
        Row: {
          company_id: string
          created_at: string
          error: string | null
          export_job_id: string
          id: string
          invoice_id: string | null
          invoice_number: string | null
          pohoda_cislo: string | null
          pohoda_stav: string | null
          potvrdene_at: string | null
          status: string
        }
        Insert: {
          company_id: string
          created_at?: string
          error?: string | null
          export_job_id: string
          id?: string
          invoice_id?: string | null
          invoice_number?: string | null
          pohoda_cislo?: string | null
          pohoda_stav?: string | null
          potvrdene_at?: string | null
          status?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          error?: string | null
          export_job_id?: string
          id?: string
          invoice_id?: string | null
          invoice_number?: string | null
          pohoda_cislo?: string | null
          pohoda_stav?: string | null
          potvrdene_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "export_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "export_logs_export_job_id_fkey"
            columns: ["export_job_id"]
            isOneToOne: false
            referencedRelation: "export_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "export_logs_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          company_id: string | null
          created_at: string
          id: string
          kind: string
          message: string
          resolved_at: string | null
          url: string | null
          user_agent: string | null
          user_id: string
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          id?: string
          kind: string
          message: string
          resolved_at?: string | null
          url?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          message?: string
          resolved_at?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      financing_charges: {
        Row: {
          amount: number
          bank_transaction_id: string
          charged_on: string
          company_id: string
          contract_id: string
          created_at: string
          created_by: string | null
          currency: string
          id: string
          kind: string
          note: string | null
          source: string
        }
        Insert: {
          amount: number
          bank_transaction_id: string
          charged_on: string
          company_id: string
          contract_id: string
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          kind: string
          note?: string | null
          source?: string
        }
        Update: {
          amount?: number
          bank_transaction_id?: string
          charged_on?: string
          company_id?: string
          contract_id?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          kind?: string
          note?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "financing_charges_bank_transaction_id_fkey"
            columns: ["bank_transaction_id"]
            isOneToOne: true
            referencedRelation: "bank_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financing_charges_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financing_charges_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "financing_contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      financing_contracts: {
        Row: {
          account_iban: string | null
          bank_account_id: string | null
          company_id: string
          contract_number: string | null
          counterparty_hint: string | null
          created_at: string
          created_by: string | null
          credit_limit: number | null
          currency: string
          day_count: string
          document_path: string | null
          down_payment: number
          first_due_date: string | null
          id: string
          interest_from: string | null
          interest_period: string | null
          interest_rate: number
          kind: Database["public"]["Enums"]["financing_kind"]
          limit_fee_yearly: number | null
          name: string
          note: string | null
          payment_amount: number | null
          principal: number | null
          provider_name: string | null
          provider_ico: string | null
          provider_dic: string | null
          provider_ic_dph: string | null
          provider_street: string | null
          provider_city: string | null
          provider_zip: string | null
          provider_country: string | null
          fixing_offset_days: number | null
          fixing_rule: string | null
          index_floor: number | null
          rate_margin: number | null
          rate_reset: string | null
          rate_type: string
          reference_index: string | null
          residual_value: number
          schedule_source: string
          status: string
          term_months: number | null
          updated_at: string
          valid_until: string | null
          variable_symbol: string | null
          vat_rate: number
          vehicle_id: string | null
          kv_clenenie: string | null
          pohoda_clenenie_dph: string | null
          pohoda_predkontacia: string | null
          pohoda_rad: string | null
          number_series_id: string | null
          pohoda_rozuctovanie: Json
        }
        Insert: {
          account_iban?: string | null
          bank_account_id?: string | null
          company_id: string
          contract_number?: string | null
          counterparty_hint?: string | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number | null
          currency?: string
          day_count?: string
          document_path?: string | null
          down_payment?: number
          first_due_date?: string | null
          id?: string
          interest_from?: string | null
          interest_period?: string | null
          interest_rate?: number
          kind: Database["public"]["Enums"]["financing_kind"]
          limit_fee_yearly?: number | null
          name: string
          note?: string | null
          payment_amount?: number | null
          principal?: number | null
          provider_name?: string | null
          provider_ico?: string | null
          provider_dic?: string | null
          provider_ic_dph?: string | null
          provider_street?: string | null
          provider_city?: string | null
          provider_zip?: string | null
          provider_country?: string | null
          fixing_offset_days?: number | null
          fixing_rule?: string | null
          index_floor?: number | null
          rate_margin?: number | null
          rate_reset?: string | null
          rate_type?: string
          reference_index?: string | null
          residual_value?: number
          schedule_source?: string
          status?: string
          term_months?: number | null
          updated_at?: string
          valid_until?: string | null
          variable_symbol?: string | null
          vat_rate?: number
          vehicle_id?: string | null
          kv_clenenie?: string | null
          pohoda_clenenie_dph?: string | null
          pohoda_predkontacia?: string | null
          pohoda_rad?: string | null
          number_series_id?: string | null
          pohoda_rozuctovanie?: Json
        }
        Update: {
          account_iban?: string | null
          bank_account_id?: string | null
          company_id?: string
          contract_number?: string | null
          counterparty_hint?: string | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number | null
          currency?: string
          day_count?: string
          document_path?: string | null
          down_payment?: number
          first_due_date?: string | null
          id?: string
          interest_from?: string | null
          interest_period?: string | null
          interest_rate?: number
          kind?: Database["public"]["Enums"]["financing_kind"]
          limit_fee_yearly?: number | null
          name?: string
          note?: string | null
          payment_amount?: number | null
          principal?: number | null
          provider_name?: string | null
          provider_ico?: string | null
          provider_dic?: string | null
          provider_ic_dph?: string | null
          provider_street?: string | null
          provider_city?: string | null
          provider_zip?: string | null
          provider_country?: string | null
          fixing_offset_days?: number | null
          fixing_rule?: string | null
          index_floor?: number | null
          rate_margin?: number | null
          rate_reset?: string | null
          rate_type?: string
          reference_index?: string | null
          residual_value?: number
          schedule_source?: string
          status?: string
          term_months?: number | null
          updated_at?: string
          valid_until?: string | null
          variable_symbol?: string | null
          vat_rate?: number
          vehicle_id?: string | null
          kv_clenenie?: string | null
          pohoda_clenenie_dph?: string | null
          pohoda_predkontacia?: string | null
          pohoda_rad?: string | null
          number_series_id?: string | null
          pohoda_rozuctovanie?: Json
        }
        Relationships: [
          {
            foreignKeyName: "financing_contracts_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financing_contracts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financing_contracts_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      financing_rate_periods: {
        Row: {
          company_id: string
          contract_id: string
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          period_start: string
          rate: number
          source: string
          updated_at: string
        }
        Insert: {
          company_id: string
          contract_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          period_start: string
          rate: number
          source?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          contract_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          period_start?: string
          rate?: number
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "financing_rate_periods_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financing_rate_periods_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "financing_contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      pokladne: {
        Row: {
          aktivna: boolean
          company_id: string
          created_at: string
          id: string
          kod_pohoda: string | null
          mena: string
          nazov: string
          poradie: number
          predvolena: boolean
          updated_at: string
        }
        Insert: {
          aktivna?: boolean
          company_id: string
          created_at?: string
          id?: string
          kod_pohoda?: string | null
          mena?: string
          nazov: string
          poradie?: number
          predvolena?: boolean
          updated_at?: string
        }
        Update: {
          aktivna?: boolean
          company_id?: string
          created_at?: string
          id?: string
          kod_pohoda?: string | null
          mena?: string
          nazov?: string
          poradie?: number
          predvolena?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pokladne_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      referencne_sadzby: {
        Row: {
          datum: string
          druh: string
          hodnota: number
          index: string
          nacitane: string
          zdroj: string
        }
        Insert: {
          datum: string
          druh: string
          hodnota: number
          index: string
          nacitane?: string
          zdroj: string
        }
        Update: {
          datum?: string
          druh?: string
          hodnota?: number
          index?: string
          nacitane?: string
          zdroj?: string
        }
        Relationships: []
      }
      financing_installments: {
        Row: {
          amount: number
          bank_transaction_id: string | null
          company_id: string
          contract_id: string
          created_at: string
          due_date: string
          id: string
          interest_part: number
          note: string | null
          number: number
          paid_amount: number | null
          paid_at: string | null
          principal_part: number
          remaining_principal: number
          updated_at: string
          vat_amount: number
          exported_at: string | null
          cislo_dokladu: string | null
          number_series_id: string | null
          insurance_part: number
          kv_clenenie: string | null
          pohoda_clenenie_dph: string | null
          pohoda_predkontacia: string | null
          pohoda_rozuctovanie: Json
          pohoda_rad: string | null
        }
        Insert: {
          amount: number
          bank_transaction_id?: string | null
          company_id: string
          contract_id: string
          created_at?: string
          due_date: string
          id?: string
          interest_part?: number
          note?: string | null
          number: number
          paid_amount?: number | null
          paid_at?: string | null
          principal_part?: number
          remaining_principal?: number
          updated_at?: string
          vat_amount?: number
          exported_at?: string | null
          cislo_dokladu?: string | null
          number_series_id?: string | null
          insurance_part?: number
          kv_clenenie?: string | null
          pohoda_clenenie_dph?: string | null
          pohoda_predkontacia?: string | null
          pohoda_rozuctovanie?: Json
          pohoda_rad?: string | null
        }
        Update: {
          amount?: number
          bank_transaction_id?: string | null
          company_id?: string
          contract_id?: string
          created_at?: string
          due_date?: string
          id?: string
          interest_part?: number
          note?: string | null
          number?: number
          paid_amount?: number | null
          paid_at?: string | null
          principal_part?: number
          remaining_principal?: number
          updated_at?: string
          vat_amount?: number
          exported_at?: string | null
          cislo_dokladu?: string | null
          number_series_id?: string | null
          insurance_part?: number
          kv_clenenie?: string | null
          pohoda_clenenie_dph?: string | null
          pohoda_predkontacia?: string | null
          pohoda_rozuctovanie?: Json
          pohoda_rad?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "financing_installments_bank_transaction_id_fkey"
            columns: ["bank_transaction_id"]
            isOneToOne: false
            referencedRelation: "bank_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financing_installments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financing_installments_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "financing_contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      fuel_records: {
        Row: {
          company_id: string
          created_at: string
          fuel_date: string
          id: string
          liters: number
          price_per_liter: number
          receipt_number: string | null
          station_name: string | null
          total_amount: number
          vehicle_id: string
          external_source: string | null
          external_id: string | null
          imported_at: string | null
          raw_provider_data: Json | null
          odometer_km: number | null
        }
        Insert: {
          company_id: string
          created_at?: string
          fuel_date: string
          id?: string
          liters: number
          price_per_liter: number
          receipt_number?: string | null
          station_name?: string | null
          total_amount: number
          vehicle_id: string
          external_source?: string | null
          external_id?: string | null
          imported_at?: string | null
          raw_provider_data?: Json | null
          odometer_km?: number | null
        }
        Update: {
          company_id?: string
          created_at?: string
          fuel_date?: string
          id?: string
          liters?: number
          price_per_liter?: number
          receipt_number?: string | null
          station_name?: string | null
          total_amount?: number
          vehicle_id?: string
          external_source?: string | null
          external_id?: string | null
          imported_at?: string | null
          raw_provider_data?: Json | null
          odometer_km?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fuel_records_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fuel_records_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      geokod_cache: {
        Row: {
          adresa: string | null
          created_at: string
          kluc: string
          lat: number
          lon: number
        }
        Insert: {
          adresa?: string | null
          created_at?: string
          kluc: string
          lat: number
          lon: number
        }
        Update: {
          adresa?: string | null
          created_at?: string
          kluc?: string
          lat?: number
          lon?: number
        }
        Relationships: []
      }
      google_seo_connections: {
        Row: {
          access_token_enc: string | null
          connected_at: string
          connected_by: string | null
          expires_at: string | null
          id: string
          property_id: string | null
          refresh_token_enc: string
          scope: string | null
          type: string
          updated_at: string
        }
        Insert: {
          access_token_enc?: string | null
          connected_at?: string
          connected_by?: string | null
          expires_at?: string | null
          id?: string
          property_id?: string | null
          refresh_token_enc: string
          scope?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          access_token_enc?: string | null
          connected_at?: string
          connected_by?: string | null
          expires_at?: string | null
          id?: string
          property_id?: string | null
          refresh_token_enc?: string
          scope?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      import_jobs: {
        Row: {
          company_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          error_message: string | null
          failed_rows: number
          file_name: string | null
          file_path: string | null
          id: string
          imported_customers: number
          imported_invoices: number
          mapping: Json | null
          options: Json
          preview: Json | null
          processed_rows: number
          result: Json | null
          source: string
          status: string
          total_rows: number
        }
        Insert: {
          company_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          failed_rows?: number
          file_name?: string | null
          file_path?: string | null
          id?: string
          imported_customers?: number
          imported_invoices?: number
          mapping?: Json | null
          options?: Json
          preview?: Json | null
          processed_rows?: number
          result?: Json | null
          source?: string
          status?: string
          total_rows?: number
        }
        Update: {
          company_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          failed_rows?: number
          file_name?: string | null
          file_path?: string | null
          id?: string
          imported_customers?: number
          imported_invoices?: number
          mapping?: Json | null
          options?: Json
          preview?: Json | null
          processed_rows?: number
          result?: Json | null
          source?: string
          status?: string
          total_rows?: number
        }
        Relationships: [
          {
            foreignKeyName: "import_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      import_logs: {
        Row: {
          company_id: string
          created_at: string
          entity_type: string
          id: string
          import_job_id: string
          message: string | null
          raw_data: Json | null
          row_number: number | null
          status: string
        }
        Insert: {
          company_id: string
          created_at?: string
          entity_type: string
          id?: string
          import_job_id: string
          message?: string | null
          raw_data?: Json | null
          row_number?: number | null
          status: string
        }
        Update: {
          company_id?: string
          created_at?: string
          entity_type?: string
          id?: string
          import_job_id?: string
          message?: string | null
          raw_data?: Json | null
          row_number?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_logs_import_job_id_fkey"
            columns: ["import_job_id"]
            isOneToOne: false
            referencedRelation: "import_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_nepriradene: {
        Row: {
          company_id: string | null
          detail: string | null
          from_email: string | null
          id: string
          prilohy: Json
          provider_email_id: string | null
          received_at: string
          status: string
          subject: string | null
          user_id: string
          zdroj: string
          file_path: string | null
          file_name: string | null
          file_mime: string | null
          file_size: number | null
          ai: Json | null
        }
        Insert: {
          company_id?: string | null
          detail?: string | null
          from_email?: string | null
          id?: string
          prilohy?: Json
          provider_email_id?: string | null
          received_at?: string
          status?: string
          subject?: string | null
          user_id: string
          zdroj?: string
          file_path?: string | null
          file_name?: string | null
          file_mime?: string | null
          file_size?: number | null
          ai?: Json | null
        }
        Update: {
          company_id?: string | null
          detail?: string | null
          from_email?: string | null
          id?: string
          prilohy?: Json
          provider_email_id?: string | null
          received_at?: string
          status?: string
          subject?: string | null
          user_id?: string
          zdroj?: string
          file_path?: string | null
          file_name?: string | null
          file_mime?: string | null
          file_size?: number | null
          ai?: Json | null
        }
        Relationships: []
      }
      mail_rozdelovace: {
        Row: {
          active: boolean
          created_at: string
          last_received_at: string | null
          local_part: string
          user_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          last_received_at?: string | null
          local_part: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          last_received_at?: string | null
          local_part?: string
          user_id?: string
        }
        Relationships: []
      }
      nastavenia_zoznamov: {
        Row: {
          company_id: string | null
          filtre: Json
          id: string
          stlpce: string[] | null
          updated_at: string
          user_id: string
          zoznam: string
        }
        Insert: {
          company_id?: string | null
          filtre?: Json
          id?: string
          stlpce?: string[] | null
          updated_at?: string
          user_id: string
          zoznam: string
        }
        Update: {
          company_id?: string | null
          filtre?: Json
          id?: string
          stlpce?: string[] | null
          updated_at?: string
          user_id?: string
          zoznam?: string
        }
        Relationships: []
      }
      prilohy_dokladov: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          expense_document_id: string | null
          id: string
          mime: string | null
          name: string
          path: string
          purchase_invoice_id: string | null
          size: number | null
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          expense_document_id?: string | null
          id?: string
          mime?: string | null
          name: string
          path: string
          purchase_invoice_id?: string | null
          size?: number | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          expense_document_id?: string | null
          id?: string
          mime?: string | null
          name?: string
          path?: string
          purchase_invoice_id?: string | null
          size?: number | null
        }
        Relationships: []
      }
      nespracovane_doklady: {
        Row: {
          subor_hash: string | null
          ai: Json | null
          chyba: string | null
          company_id: string
          created_at: string
          created_by: string | null
          druh: string | null
          file_mime: string | null
          file_name: string | null
          file_path: string | null
          file_size: number | null
          id: string
          inbox_message_id: string | null
          stav: string
          udaje: Json
          updated_at: string
          zdroj: string
          doklado_id: string | null
          cez_rozdelovac: boolean
        }
        Insert: {
          subor_hash?: string | null
          ai?: Json | null
          chyba?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          druh?: string | null
          file_mime?: string | null
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          id?: string
          inbox_message_id?: string | null
          stav?: string
          udaje?: Json
          updated_at?: string
          zdroj?: string
          doklado_id?: string | null
          cez_rozdelovac?: boolean
        }
        Update: {
          subor_hash?: string | null
          ai?: Json | null
          chyba?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          druh?: string | null
          file_mime?: string | null
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          id?: string
          inbox_message_id?: string | null
          stav?: string
          udaje?: Json
          updated_at?: string
          zdroj?: string
          doklado_id?: string | null
          cez_rozdelovac?: boolean
        }
        Relationships: []
      }
      inbox_addresses: {
        Row: {
          active: boolean
          company_id: string
          created_at: string
          id: string
          last_received_at: string | null
          local_part: string
          user_id: string
        }
        Insert: {
          active?: boolean
          company_id: string
          created_at?: string
          id?: string
          last_received_at?: string | null
          local_part: string
          user_id: string
        }
        Update: {
          active?: boolean
          company_id?: string
          created_at?: string
          id?: string
          last_received_at?: string | null
          local_part?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inbox_addresses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      inbox_messages: {
        Row: {
          created_nespracovane_ids: string[]
          address_id: string | null
          attachment_count: number
          company_id: string
          created_invoice_ids: string[]
          created_other_ids: string[]
          detail: string | null
          from_email: string | null
          id: string
          provider_email_id: string | null
          received_at: string
          status: string
          subject: string | null
          text_mailu: string | null
          to_email: string | null
        }
        Insert: {
          created_nespracovane_ids?: string[]
          address_id?: string | null
          attachment_count?: number
          company_id: string
          created_invoice_ids?: string[]
          created_other_ids?: string[]
          detail?: string | null
          from_email?: string | null
          id?: string
          provider_email_id?: string | null
          received_at?: string
          status?: string
          subject?: string | null
          text_mailu?: string | null
          to_email?: string | null
        }
        Update: {
          created_nespracovane_ids?: string[]
          address_id?: string | null
          attachment_count?: number
          company_id?: string
          created_invoice_ids?: string[]
          created_other_ids?: string[]
          detail?: string | null
          from_email?: string | null
          id?: string
          provider_email_id?: string | null
          received_at?: string
          status?: string
          subject?: string | null
          text_mailu?: string | null
          to_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inbox_messages_address_id_fkey"
            columns: ["address_id"]
            isOneToOne: false
            referencedRelation: "inbox_addresses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inbox_messages_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      inbox_verifications: {
        Row: {
          code: string | null
          company_id: string
          confirm_url: string | null
          confirmed_at: string | null
          expires_at: string
          id: string
          provider: string
          received_at: string
          source_email: string | null
        }
        Insert: {
          code?: string | null
          company_id: string
          confirm_url?: string | null
          confirmed_at?: string | null
          expires_at?: string
          id?: string
          provider?: string
          received_at?: string
          source_email?: string | null
        }
        Update: {
          code?: string | null
          company_id?: string
          confirm_url?: string | null
          confirmed_at?: string | null
          expires_at?: string
          id?: string
          provider?: string
          received_at?: string
          source_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inbox_verifications_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_count_items: {
        Row: {
          counted_quantity: number | null
          created_at: string
          difference: number | null
          expected_quantity: number
          id: string
          inventory_count_id: string
          note: string | null
          stock_item_id: string
        }
        Insert: {
          counted_quantity?: number | null
          created_at?: string
          difference?: number | null
          expected_quantity?: number
          id?: string
          inventory_count_id: string
          note?: string | null
          stock_item_id: string
        }
        Update: {
          counted_quantity?: number | null
          created_at?: string
          difference?: number | null
          expected_quantity?: number
          id?: string
          inventory_count_id?: string
          note?: string | null
          stock_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_count_items_inventory_count_id_fkey"
            columns: ["inventory_count_id"]
            isOneToOne: false
            referencedRelation: "inventory_counts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_count_items_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_count_items_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items_with_availability"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_counts: {
        Row: {
          company_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          started_at: string
          status: Database["public"]["Enums"]["inventory_count_status"]
          updated_at: string
          warehouse_id: string
        }
        Insert: {
          company_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          started_at?: string
          status?: Database["public"]["Enums"]["inventory_count_status"]
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          company_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          started_at?: string
          status?: Database["public"]["Enums"]["inventory_count_status"]
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_counts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_counts_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_attachments: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          invoice_id: string | null
          mime: string | null
          name: string
          path: string
          quote_id: string | null
          sales_order_id: string | null
          size: number | null
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id?: string | null
          mime?: string | null
          name: string
          path: string
          quote_id?: string | null
          sales_order_id?: string | null
          size?: number | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id?: string | null
          mime?: string | null
          name?: string
          path?: string
          quote_id?: string | null
          sales_order_id?: string | null
          size?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_attachments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_attachments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_email_logs: {
        Row: {
          company_id: string
          created_at: string
          error_message: string | null
          id: string
          invoice_id: string
          message: string | null
          provider_message_id: string | null
          recipient_email: string
          sent_at: string | null
          status: string
          subject: string
        }
        Insert: {
          company_id: string
          created_at?: string
          error_message?: string | null
          id?: string
          invoice_id: string
          message?: string | null
          provider_message_id?: string | null
          recipient_email: string
          sent_at?: string | null
          status?: string
          subject: string
        }
        Update: {
          company_id?: string
          created_at?: string
          error_message?: string | null
          id?: string
          invoice_id?: string
          message?: string | null
          provider_message_id?: string | null
          recipient_email?: string
          sent_at?: string | null
          status?: string
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_email_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_email_logs_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_advances: {
        Row: {
          advance_invoice_id: string
          amount: number
          company_id: string
          created_at: string
          id: string
          invoice_id: string
        }
        Insert: {
          advance_invoice_id: string
          amount: number
          company_id: string
          created_at?: string
          id?: string
          invoice_id: string
        }
        Update: {
          advance_invoice_id?: string
          amount?: number
          company_id?: string
          created_at?: string
          id?: string
          invoice_id?: string
        }
        Relationships: []
      }
      invoice_items: {
        Row: {
          prenesenie: boolean
          colny_kod: string | null
          hmotnost_kg: number | null
          krajina_povodu: string | null
          created_at: string
          description: string | null
          id: string
          invoice_id: string
          name: string
          position: number
          product_id: string | null
          sales_order_item_id: string | null
          quantity: number
          stock_item_id: string | null
          subtotal: number
          total: number
          unit: string
          unit_price: number
          vat_amount: number
          vat_rate: number
          discount_percent: number
          pohoda_predkontacia: string | null
          pohoda_clenenie_dph: string | null
          kv_clenenie: string | null
          stredisko: string | null
          cinnost: string | null
        }
        Insert: {
          prenesenie?: boolean
          colny_kod?: string | null
          hmotnost_kg?: number | null
          krajina_povodu?: string | null
          created_at?: string
          description?: string | null
          id?: string
          invoice_id: string
          name: string
          position?: number
          product_id?: string | null
          sales_order_item_id?: string | null
          quantity?: number
          stock_item_id?: string | null
          subtotal?: number
          total?: number
          unit?: string
          unit_price?: number
          vat_amount?: number
          vat_rate?: number
          discount_percent?: number
          pohoda_predkontacia?: string | null
          pohoda_clenenie_dph?: string | null
          kv_clenenie?: string | null
          stredisko?: string | null
          cinnost?: string | null
        }
        Update: {
          prenesenie?: boolean
          colny_kod?: string | null
          hmotnost_kg?: number | null
          krajina_povodu?: string | null
          created_at?: string
          description?: string | null
          id?: string
          invoice_id?: string
          name?: string
          position?: number
          product_id?: string | null
          sales_order_item_id?: string | null
          quantity?: number
          stock_item_id?: string | null
          subtotal?: number
          total?: number
          unit?: string
          unit_price?: number
          vat_amount?: number
          vat_rate?: number
          discount_percent?: number
          pohoda_predkontacia?: string | null
          pohoda_clenenie_dph?: string | null
          kv_clenenie?: string | null
          stredisko?: string | null
          cinnost?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items_with_availability"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_number_reservations: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          device: string | null
          expires_at: string
          id: string
          invoice_id: string | null
          invoice_number: string
          issue_date: string
          sequence_number: number
          used_at: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          device?: string | null
          expires_at: string
          id?: string
          invoice_id?: string | null
          invoice_number: string
          issue_date: string
          sequence_number: number
          used_at?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          device?: string | null
          expires_at?: string
          id?: string
          invoice_id?: string | null
          invoice_number?: string
          issue_date?: string
          sequence_number?: number
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_number_reservations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_number_reservations_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_payment_links: {
        Row: {
          amount_cents: number
          company_id: string
          created_at: string
          created_by: string | null
          currency: string
          expires_at: string | null
          gw_url: string | null
          id: string
          invoice_id: string
          paid_at: string | null
          provider: string
          provider_payment_id: string | null
          sandbox_mode: boolean
          status: string
          token: string
          updated_at: string
        }
        Insert: {
          amount_cents: number
          company_id: string
          created_at?: string
          created_by?: string | null
          currency?: string
          expires_at?: string | null
          gw_url?: string | null
          id?: string
          invoice_id: string
          paid_at?: string | null
          provider?: string
          provider_payment_id?: string | null
          sandbox_mode?: boolean
          status?: string
          token: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          expires_at?: string | null
          gw_url?: string | null
          id?: string
          invoice_id?: string
          paid_at?: string | null
          provider?: string
          provider_payment_id?: string | null
          sandbox_mode?: boolean
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_payment_links_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_payment_links_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_reminders: {
        Row: {
          company_id: string
          created_at: string
          email_to: string
          error_message: string | null
          id: string
          invoice_id: string
          message: string | null
          provider_message_id: string | null
          reminder_number: number
          sent_at: string
          status: string
          subject: string | null
          triggered_by: string
          sent_by: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          email_to: string
          error_message?: string | null
          id?: string
          invoice_id: string
          message?: string | null
          provider_message_id?: string | null
          reminder_number: number
          sent_at?: string
          status?: string
          subject?: string | null
          triggered_by?: string
          sent_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          email_to?: string
          error_message?: string | null
          id?: string
          invoice_id?: string
          message?: string | null
          provider_message_id?: string | null
          reminder_number?: number
          sent_at?: string
          status?: string
          subject?: string | null
          triggered_by?: string
          sent_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_reminders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_reminders_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          customer_emaily_na_doklade: string[]
          pokladna_id: string | null
          naposledy_zauctoval: string | null
          naposledy_zauctovane_at: string | null
          exchange_rate_source: string | null
          advance_amount: number | null
          advance_invoice_id: string | null
          approval_note: string | null
          approval_requested_at: string | null
          approval_responded_at: string | null
          approval_status: string | null
          approval_token: string | null
          cancelled_at: string | null
          company_id: string
          constant_symbol: string | null
          created_at: string
          created_by: string | null
          currency: string
          customer_city: string | null
          customer_country: string | null
          customer_dic: string | null
          customer_email: string | null
          customer_ic_dph: string | null
          customer_ico: string | null
          customer_id: string | null
          payment_account_id: string | null
          payment_iban: string | null
          payment_swift: string | null
          payment_bank_name: string | null
          customer_name: string | null
          customer_street: string | null
          customer_zip: string | null
          de_hinweis_aufbewahrung: boolean
          deferred_stock_issue: boolean
          deleted_at: string | null
          delivery_date: string | null
          datum_dph: string | null
          delivery_method: string | null
          due_date: string
          external_id: string | null
          exported_at: string | null
          id: string
          import_source: string | null
          imported_at: string | null
          intro_note: string | null
          invoice_number: string
          issue_date: string
          job_id: string | null
          language: string | null
          notes: string | null
          opravuje_fakturu_id: string | null
          povodna_splatnost: string | null
          predlzenie_poznamka: string | null
          predlzene_at: string | null
          predlzil: string | null
          oprava_25a: boolean
          order_number: string | null
          original_external_id: string | null
          paid_at: string | null
          payment_method: string | null
          pdf_source_hash: string | null
          pdf_token: string | null
          pdf_url: string | null
          public_token: string | null
          reminders_enabled: boolean
          reverse_charge: boolean
          pdp_druh: string | null
          reverse_charge_type: string | null
          rounding_mode: string | null
          sales_order_id: string | null
          sent_at: string | null
          sequence_number: number | null
          specific_symbol: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          subtotal: number
          total: number
          type: Database["public"]["Enums"]["invoice_type"]
          updated_at: string
          variable_symbol: string | null
          vat_total: number
          eu_plnenie: string | null
          exchange_rate: number | null
          exchange_rate_date: string | null
          subtotal_eur: number | null
          vat_total_eur: number | null
          vystavil_email: string | null
          vystavil_meno: string | null
          vystavil_telefon: string | null
          total_eur: number | null
          oss: boolean
          oss_country: string | null
          osobitna_uprava: string | null
          discount_total: number
          discount_type: string | null
          discount_value: number
          number_series_id: string | null
          pohoda_predkontacia: string | null
          pohoda_clenenie_dph: string | null
          kv_clenenie: string | null
          zauctovane_at: string | null
          zauctoval: string | null
          stredisko: string | null
          cinnost: string | null
          clenenie_auto_at: string | null
          clenenie_zdroj: string | null
          kv_zdroj: string | null
          predkontacia_zdroj: string | null
          int_poznamka: string | null
          pravidlo_id: string | null
          zasielkovna_id: string | null
          zasielkovna_cislo: string | null
          zasielkovna_stav: string | null
          zasielkovna_stav_at: string | null
          pohoda_verzia: number
          zauctovanie_zdroj: string | null
          zauctovanie_istota: number | null
          auto_uctovanie_navrh: Json | null
          auto_uctovanie_at: string | null
          doklado_id: string | null
          dodaci_list: boolean
          zobrazit_peciatku: boolean | null
          stav_id: string | null
          komentar: string | null
          stitky: string[]
          prvy_export_at: string | null
          pocet_exportov: number
          export_cesta: string | null
          vratene_z_pohody_at: string | null
          oprava_zauctovania_at: string | null
          oprava_zauctovania_povodne: Json | null
          rozuctovanie: Json | null
        }
        Insert: {
          customer_emaily_na_doklade?: string[]
          pokladna_id?: string | null
          naposledy_zauctoval?: string | null
          naposledy_zauctovane_at?: string | null
          exchange_rate_source?: string | null
          advance_amount?: number | null
          advance_invoice_id?: string | null
          approval_note?: string | null
          approval_requested_at?: string | null
          approval_responded_at?: string | null
          approval_status?: string | null
          approval_token?: string | null
          cancelled_at?: string | null
          company_id: string
          constant_symbol?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_city?: string | null
          customer_country?: string | null
          customer_dic?: string | null
          customer_email?: string | null
          customer_ic_dph?: string | null
          customer_ico?: string | null
          customer_id?: string | null
          payment_account_id?: string | null
          payment_iban?: string | null
          payment_swift?: string | null
          payment_bank_name?: string | null
          customer_name?: string | null
          customer_street?: string | null
          customer_zip?: string | null
          de_hinweis_aufbewahrung?: boolean
          deferred_stock_issue?: boolean
          deleted_at?: string | null
          delivery_date?: string | null
          datum_dph?: string | null
          delivery_method?: string | null
          due_date?: string
          external_id?: string | null
          exported_at?: string | null
          id?: string
          import_source?: string | null
          imported_at?: string | null
          intro_note?: string | null
          invoice_number: string
          issue_date?: string
          job_id?: string | null
          language?: string | null
          notes?: string | null
          opravuje_fakturu_id?: string | null
          povodna_splatnost?: string | null
          predlzenie_poznamka?: string | null
          predlzene_at?: string | null
          predlzil?: string | null
          oprava_25a?: boolean
          order_number?: string | null
          original_external_id?: string | null
          paid_at?: string | null
          payment_method?: string | null
          pdf_source_hash?: string | null
          pdf_token?: string | null
          pdf_url?: string | null
          public_token?: string | null
          reminders_enabled?: boolean
          reverse_charge?: boolean
          pdp_druh?: string | null
          reverse_charge_type?: string | null
          rounding_mode?: string | null
          sales_order_id?: string | null
          sent_at?: string | null
          sequence_number?: number | null
          specific_symbol?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          subtotal?: number
          total?: number
          type?: Database["public"]["Enums"]["invoice_type"]
          updated_at?: string
          variable_symbol?: string | null
          vat_total?: number
          eu_plnenie?: string | null
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          subtotal_eur?: number | null
          vat_total_eur?: number | null
          vystavil_email?: string | null
          vystavil_meno?: string | null
          vystavil_telefon?: string | null
          total_eur?: number | null
          oss?: boolean
          oss_country?: string | null
          osobitna_uprava?: string | null
          discount_total?: number
          discount_type?: string | null
          discount_value?: number
          number_series_id?: string | null
          pohoda_predkontacia?: string | null
          pohoda_clenenie_dph?: string | null
          kv_clenenie?: string | null
          zauctovane_at?: string | null
          zauctoval?: string | null
          stredisko?: string | null
          cinnost?: string | null
          clenenie_auto_at?: string | null
          clenenie_zdroj?: string | null
          kv_zdroj?: string | null
          predkontacia_zdroj?: string | null
          int_poznamka?: string | null
          pravidlo_id?: string | null
          zasielkovna_id?: string | null
          zasielkovna_cislo?: string | null
          zasielkovna_stav?: string | null
          zasielkovna_stav_at?: string | null
          pohoda_verzia?: number
          zauctovanie_zdroj?: string | null
          zauctovanie_istota?: number | null
          auto_uctovanie_navrh?: Json | null
          auto_uctovanie_at?: string | null
          doklado_id?: string | null
          dodaci_list?: boolean
          zobrazit_peciatku?: boolean | null
          stav_id?: string | null
          komentar?: string | null
          stitky?: string[]
          prvy_export_at?: string | null
          pocet_exportov?: number
          export_cesta?: string | null
          vratene_z_pohody_at?: string | null
          oprava_zauctovania_at?: string | null
          oprava_zauctovania_povodne?: Json | null
          rozuctovanie?: Json | null
        }
        Update: {
          customer_emaily_na_doklade?: string[]
          pokladna_id?: string | null
          naposledy_zauctoval?: string | null
          naposledy_zauctovane_at?: string | null
          exchange_rate_source?: string | null
          advance_amount?: number | null
          advance_invoice_id?: string | null
          approval_note?: string | null
          approval_requested_at?: string | null
          approval_responded_at?: string | null
          approval_status?: string | null
          approval_token?: string | null
          cancelled_at?: string | null
          company_id?: string
          constant_symbol?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_city?: string | null
          customer_country?: string | null
          customer_dic?: string | null
          customer_email?: string | null
          customer_ic_dph?: string | null
          customer_ico?: string | null
          customer_id?: string | null
          payment_account_id?: string | null
          payment_iban?: string | null
          payment_swift?: string | null
          payment_bank_name?: string | null
          customer_name?: string | null
          customer_street?: string | null
          customer_zip?: string | null
          de_hinweis_aufbewahrung?: boolean
          deferred_stock_issue?: boolean
          deleted_at?: string | null
          delivery_date?: string | null
          datum_dph?: string | null
          delivery_method?: string | null
          due_date?: string
          external_id?: string | null
          exported_at?: string | null
          id?: string
          import_source?: string | null
          imported_at?: string | null
          intro_note?: string | null
          invoice_number?: string
          issue_date?: string
          job_id?: string | null
          language?: string | null
          notes?: string | null
          opravuje_fakturu_id?: string | null
          povodna_splatnost?: string | null
          predlzenie_poznamka?: string | null
          predlzene_at?: string | null
          predlzil?: string | null
          oprava_25a?: boolean
          order_number?: string | null
          original_external_id?: string | null
          paid_at?: string | null
          payment_method?: string | null
          pdf_source_hash?: string | null
          pdf_token?: string | null
          pdf_url?: string | null
          public_token?: string | null
          reminders_enabled?: boolean
          reverse_charge?: boolean
          pdp_druh?: string | null
          reverse_charge_type?: string | null
          rounding_mode?: string | null
          sales_order_id?: string | null
          sent_at?: string | null
          sequence_number?: number | null
          specific_symbol?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          subtotal?: number
          total?: number
          type?: Database["public"]["Enums"]["invoice_type"]
          updated_at?: string
          variable_symbol?: string | null
          vat_total?: number
          eu_plnenie?: string | null
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          subtotal_eur?: number | null
          vat_total_eur?: number | null
          vystavil_email?: string | null
          vystavil_meno?: string | null
          vystavil_telefon?: string | null
          total_eur?: number | null
          oss?: boolean
          oss_country?: string | null
          osobitna_uprava?: string | null
          discount_total?: number
          discount_type?: string | null
          discount_value?: number
          number_series_id?: string | null
          pohoda_predkontacia?: string | null
          pohoda_clenenie_dph?: string | null
          kv_clenenie?: string | null
          zauctovane_at?: string | null
          zauctoval?: string | null
          stredisko?: string | null
          cinnost?: string | null
          clenenie_auto_at?: string | null
          clenenie_zdroj?: string | null
          kv_zdroj?: string | null
          predkontacia_zdroj?: string | null
          int_poznamka?: string | null
          pravidlo_id?: string | null
          zasielkovna_id?: string | null
          zasielkovna_cislo?: string | null
          zasielkovna_stav?: string | null
          zasielkovna_stav_at?: string | null
          pohoda_verzia?: number
          zauctovanie_zdroj?: string | null
          zauctovanie_istota?: number | null
          auto_uctovanie_navrh?: Json | null
          auto_uctovanie_at?: string | null
          doklado_id?: string | null
          dodaci_list?: boolean
          zobrazit_peciatku?: boolean | null
          stav_id?: string | null
          komentar?: string | null
          stitky?: string[]
          prvy_export_at?: string | null
          pocet_exportov?: number
          export_cesta?: string | null
          vratene_z_pohody_at?: string | null
          oprava_zauctovania_at?: string | null
          oprava_zauctovania_povodne?: Json | null
          rozuctovanie?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_advance_invoice_id_fkey"
            columns: ["advance_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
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
            foreignKeyName: "invoices_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_opravuje_fakturu_id_fkey"
            columns: ["opravuje_fakturu_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_sales_order_id_fkey"
            columns: ["sales_order_id"]
            isOneToOne: false
            referencedRelation: "sales_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          closed_at: string | null
          company_id: string
          created_at: string
          created_by: string | null
          customer_id: string | null
          customer_name: string | null
          end_date: string | null
          id: string
          job_number: string
          name: string
          note: string | null
          planned_cost: number | null
          planned_revenue: number | null
          start_date: string | null
          status: Database["public"]["Enums"]["job_status"]
          updated_at: string
          manazer_id: string | null
        }
        Insert: {
          closed_at?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_name?: string | null
          end_date?: string | null
          id?: string
          job_number: string
          name: string
          note?: string | null
          planned_cost?: number | null
          planned_revenue?: number | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["job_status"]
          updated_at?: string
          manazer_id?: string | null
        }
        Update: {
          closed_at?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_name?: string | null
          end_date?: string | null
          id?: string
          job_number?: string
          name?: string
          note?: string | null
          planned_cost?: number | null
          planned_revenue?: number | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["job_status"]
          updated_at?: string
          manazer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_acceptances: {
        Row: {
          accepted_at: string
          created_at: string
          document_type: string
          id: string
          ip_address: string | null
          user_agent: string | null
          user_id: string
          version: string
        }
        Insert: {
          accepted_at?: string
          created_at?: string
          document_type: string
          id?: string
          ip_address?: string | null
          user_agent?: string | null
          user_id: string
          version: string
        }
        Update: {
          accepted_at?: string
          created_at?: string
          document_type?: string
          id?: string
          ip_address?: string | null
          user_agent?: string | null
          user_id?: string
          version?: string
        }
        Relationships: []
      }
      legal_document_versions: {
        Row: {
          content_md: string | null
          created_at: string
          document_type: string
          id: string
          is_current: boolean
          published_at: string
          updated_at: string
          version: string
        }
        Insert: {
          content_md?: string | null
          created_at?: string
          document_type: string
          id?: string
          is_current?: boolean
          published_at?: string
          updated_at?: string
          version: string
        }
        Update: {
          content_md?: string | null
          created_at?: string
          document_type?: string
          id?: string
          is_current?: boolean
          published_at?: string
          updated_at?: string
          version?: string
        }
        Relationships: []
      }
      notification_reads: {
        Row: {
          company_id: string
          id: string
          notification_key: string
          read_at: string
          user_id: string
        }
        Insert: {
          company_id: string
          id?: string
          notification_key: string
          read_at?: string
          user_id: string
        }
        Update: {
          company_id?: string
          id?: string
          notification_key?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_reads_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      kos_dokladov: {
        Row: {
          company_id: string
          druh: string
          id: string
          popis: string | null
          vazby: Json | null
          zaznam: Json
          zaznam_id: string
          zmazal: string | null
          zmazane_at: string
        }
        Insert: {
          company_id: string
          druh: string
          id?: string
          popis?: string | null
          vazby?: Json | null
          zaznam: Json
          zaznam_id: string
          zmazal?: string | null
          zmazane_at?: string
        }
        Update: {
          company_id?: string
          druh?: string
          id?: string
          popis?: string | null
          vazby?: Json | null
          zaznam?: Json
          zaznam_id?: string
          zmazal?: string | null
          zmazane_at?: string
        }
        Relationships: []
      }
      partners: {
        Row: {
          active: boolean
          created_at: string
          id: string
          logo_url: string | null
          name: string
          sort_order: number
          updated_at: string
          website: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          logo_url?: string | null
          name: string
          sort_order?: number
          updated_at?: string
          website?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          logo_url?: string | null
          name?: string
          sort_order?: number
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          bank_transaction_id: string | null
          company_id: string
          created_at: string
          id: string
          invoice_id: string
          method: string | null
          note: string | null
          paid_at: string
        }
        Insert: {
          amount: number
          bank_transaction_id?: string | null
          company_id: string
          created_at?: string
          id?: string
          invoice_id: string
          method?: string | null
          note?: string | null
          paid_at?: string
        }
        Update: {
          amount?: number
          bank_transaction_id?: string | null
          company_id?: string
          created_at?: string
          id?: string
          invoice_id?: string
          method?: string | null
          note?: string | null
          paid_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_bank_transaction_id_fkey"
            columns: ["bank_transaction_id"]
            isOneToOne: false
            referencedRelation: "bank_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      platformove_oznamy: {
        Row: {
          nadpis: string | null
          text_okno: string | null
          aktivny: boolean
          created_at: string
          created_by: string | null
          id: string
          len_pre_user_id: string | null
          plati_do: string | null
          text: string | null
          trvanie_min: number
          typ: string
          zaciatok: string
        }
        Insert: {
          nadpis?: string | null
          text_okno?: string | null
          aktivny?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          len_pre_user_id?: string | null
          plati_do?: string | null
          text?: string | null
          trvanie_min?: number
          typ?: string
          zaciatok: string
        }
        Update: {
          nadpis?: string | null
          text_okno?: string | null
          aktivny?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          len_pre_user_id?: string | null
          plati_do?: string | null
          text?: string | null
          trvanie_min?: number
          typ?: string
          zaciatok?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          id: string
          role: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_audit_logs: {
        Row: {
          action: string
          admin_user_id: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          metadata: Json
        }
        Insert: {
          action: string
          admin_user_id: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          metadata?: Json
        }
        Update: {
          action?: string
          admin_user_id?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          metadata?: Json
        }
        Relationships: []
      }
      platform_free_accounts: {
        Row: {
          created_at: string
          email: string
          note: string | null
          plan_slug: string
        }
        Insert: {
          created_at?: string
          email: string
          note?: string | null
          plan_slug?: string
        }
        Update: {
          created_at?: string
          email?: string
          note?: string | null
          plan_slug?: string
        }
        Relationships: []
      }
      platform_invoices: {
        Row: {
          prenesenie_dph: boolean
          billing_payment_id: string | null
          buyer_snapshot: Json
          company_id: string
          created_at: string
          currency: string
          due_date: string
          id: string
          invoice_number: string
          issue_date: string
          plan_name: string
          plan_slug: string
          provider: string
          provider_payment_id: string | null
          public_token: string
          subtotal_cents: number
          taxable_date: string
          total_cents: number
          updated_at: string
          vat_cents: number
          vat_rate: number
        }
        Insert: {
          prenesenie_dph?: boolean
          billing_payment_id?: string | null
          buyer_snapshot?: Json
          company_id: string
          created_at?: string
          currency?: string
          due_date?: string
          id?: string
          invoice_number: string
          issue_date?: string
          plan_name: string
          plan_slug: string
          provider?: string
          provider_payment_id?: string | null
          public_token?: string
          subtotal_cents: number
          taxable_date?: string
          total_cents: number
          updated_at?: string
          vat_cents: number
          vat_rate?: number
        }
        Update: {
          prenesenie_dph?: boolean
          billing_payment_id?: string | null
          buyer_snapshot?: Json
          company_id?: string
          created_at?: string
          currency?: string
          due_date?: string
          id?: string
          invoice_number?: string
          issue_date?: string
          plan_name?: string
          plan_slug?: string
          provider?: string
          provider_payment_id?: string | null
          public_token?: string
          subtotal_cents?: number
          taxable_date?: string
          total_cents?: number
          updated_at?: string
          vat_cents?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "platform_invoices_billing_payment_id_fkey"
            columns: ["billing_payment_id"]
            isOneToOne: false
            referencedRelation: "billing_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_invoices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: []
      }
      pohoda_odoslane: {
        Row: {
          agenda: string
          company_id: string
          odoslane_at: string
          verzia: string
          zaznam_id: string
        }
        Insert: {
          agenda: string
          company_id: string
          odoslane_at?: string
          verzia: string
          zaznam_id: string
        }
        Update: {
          agenda?: string
          company_id?: string
          odoslane_at?: string
          verzia?: string
          zaznam_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pohoda_odoslane_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      predkontacie: {
        Row: {
          agenda: string
          aktivne: boolean
          company_id: string
          created_at: string
          druh: string
          id: string
          kod: string
          pohoda_id: string | null
          popis: string | null
          ucet_d: string | null
          ucet_md: string | null
          updated_at: string
          zdroj: string
          druhy_dokladov: string[]
          kategoria: string | null
          pomer: Json | null
          typ_dokladu: string | null
          typ_platby: string | null
        }
        Insert: {
          agenda?: string
          aktivne?: boolean
          company_id: string
          created_at?: string
          druh: string
          id?: string
          kod: string
          pohoda_id?: string | null
          popis?: string | null
          ucet_d?: string | null
          ucet_md?: string | null
          updated_at?: string
          zdroj?: string
          druhy_dokladov?: string[]
          kategoria?: string | null
          pomer?: Json | null
          typ_dokladu?: string | null
          typ_platby?: string | null
        }
        Update: {
          agenda?: string
          aktivne?: boolean
          company_id?: string
          created_at?: string
          druh?: string
          id?: string
          kod?: string
          pohoda_id?: string | null
          popis?: string | null
          ucet_d?: string | null
          ucet_md?: string | null
          updated_at?: string
          zdroj?: string
          druhy_dokladov?: string[]
          kategoria?: string | null
          pomer?: Json | null
          typ_dokladu?: string | null
          typ_platby?: string | null
        }
        Relationships: []
      }
      price_action_products: {
        Row: {
          company_id: string
          created_at: string
          id: string
          price_action_id: string
          product_id: string
          unit_price: number | null
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          price_action_id: string
          product_id: string
          unit_price?: number | null
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          price_action_id?: string
          product_id?: string
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "price_action_products_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_action_products_price_action_id_fkey"
            columns: ["price_action_id"]
            isOneToOne: false
            referencedRelation: "price_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_action_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      price_actions: {
        Row: {
          active: boolean
          applies_to_all: boolean
          company_id: string
          created_at: string
          deleted_at: string | null
          discount_percent: number
          id: string
          name: string
          note: string | null
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          active?: boolean
          applies_to_all?: boolean
          company_id: string
          created_at?: string
          deleted_at?: string | null
          discount_percent?: number
          id?: string
          name: string
          note?: string | null
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Update: {
          active?: boolean
          applies_to_all?: boolean
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          discount_percent?: number
          id?: string
          name?: string
          note?: string | null
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "price_actions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      price_groups: {
        Row: {
          company_id: string
          created_at: string
          deleted_at: string | null
          discount_percent: number
          id: string
          name: string
          note: string | null
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          deleted_at?: string | null
          discount_percent?: number
          id?: string
          name: string
          note?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          discount_percent?: number
          id?: string
          name?: string
          note?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_groups_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      product_prices: {
        Row: {
          company_id: string
          created_at: string
          customer_id: string | null
          id: string
          min_quantity: number
          note: string | null
          price_group_id: string | null
          product_id: string
          unit_price: number
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          customer_id?: string | null
          id?: string
          min_quantity?: number
          note?: string | null
          price_group_id?: string | null
          product_id: string
          unit_price: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          customer_id?: string | null
          id?: string
          min_quantity?: number
          note?: string | null
          price_group_id?: string | null
          product_id?: string
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_prices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_prices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_prices_price_group_id_fkey"
            columns: ["price_group_id"]
            isOneToOne: false
            referencedRelation: "price_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          colny_kod: string | null
          hmotnost_kg: number | null
          krajina_povodu: string | null
          active: boolean
          code: string | null
          company_id: string
          created_at: string
          deleted_at: string | null
          description: string | null
          id: string
          name: string
          unit: string
          unit_price: number
          updated_at: string
          vat_rate: number
          external_id: string | null
        }
        Insert: {
          colny_kod?: string | null
          hmotnost_kg?: number | null
          krajina_povodu?: string | null
          active?: boolean
          code?: string | null
          company_id: string
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          name: string
          unit?: string
          unit_price?: number
          updated_at?: string
          vat_rate?: number
          external_id?: string | null
        }
        Update: {
          colny_kod?: string | null
          hmotnost_kg?: number | null
          krajina_povodu?: string | null
          active?: boolean
          code?: string | null
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          name?: string
          unit?: string
          unit_price?: number
          updated_at?: string
          vat_rate?: number
          external_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          deletion_requested_at: string | null
          deletion_scheduled_for: string | null
          denny_suhrn: boolean
          email: string | null
          full_name: string | null
          id: string
          product_mode: string | null
          push_platform: string | null
          push_token: string | null
          push_updated_at: string | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          deletion_requested_at?: string | null
          deletion_scheduled_for?: string | null
          denny_suhrn?: boolean
          email?: string | null
          full_name?: string | null
          id: string
          product_mode?: string | null
          push_platform?: string | null
          push_token?: string | null
          push_updated_at?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          deletion_requested_at?: string | null
          deletion_scheduled_for?: string | null
          denny_suhrn?: boolean
          email?: string | null
          full_name?: string | null
          id?: string
          product_mode?: string | null
          push_platform?: string | null
          push_token?: string | null
          push_updated_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      number_series: {
        Row: {
          id: string
          company_id: string
          kind: string
          name: string
          format: string
          is_default: boolean
          active: boolean
          created_at: string
          updated_at: string
          start_from: number
        }
        Insert: {
          id?: string
          company_id: string
          kind: string
          name: string
          format: string
          is_default?: boolean
          active?: boolean
          created_at?: string
          updated_at?: string
          start_from?: number
        }
        Update: {
          id?: string
          company_id?: string
          kind?: string
          name?: string
          format?: string
          is_default?: boolean
          active?: boolean
          created_at?: string
          updated_at?: string
          start_from?: number
        }
        Relationships: []
      }
      purchase_invoices: {
        Row: {
          subor_hash: string | null
          pokladna_id: string | null
          nahrane_at: string | null
          naposledy_zauctoval: string | null
          naposledy_zauctovane_at: string | null
          exchange_rate_source: string | null
          polozky_vypnute: Json | null
          amount_total: number
          amount_without_vat: number
          company_id: string
          constant_symbol: string | null
          created_at: string
          created_by: string | null
          currency: string
          deleted_at: string | null
          due_date: string
          file_mime: string | null
          file_path: string | null
          file_size: number | null
          id: string
          invoice_number: string
          issue_date: string
          items: Json | null
          job_id: string | null
          note: string | null
          payment_date: string | null
          payment_method: string | null
          pdf_url: string | null
          received_date: string
          source: string
          specific_symbol: string | null
          status: string
          supplier_dic: string | null
          supplier_iban: string | null
          supplier_ic_dph: string | null
          supplier_ico: string | null
          supplier_name: string
          updated_at: string
          variable_symbol: string | null
          vat_amount: number
          dph_rezim: string | null
          delivery_date: string | null
          datum_dph: string | null
          odpocet: boolean
          opravuje_cislo: string | null
          exchange_rate: number | null
          amount_without_vat_eur: number | null
          pohoda_cislo: string | null
          export_job_id: string | null
          category: string | null
          pohoda_predkontacia: string | null
          pohoda_clenenie_dph: string | null
          pravidlo_id: string | null
          zauctovane_at: string | null
          zauctoval: string | null
          spracoval: string | null
          spracovane_at: string | null
          exported_at: string | null
          povodna_splatnost: string | null
          predlzenie_poznamka: string | null
          predlzene_at: string | null
          predlzil: string | null
          advance_amount: number | null
          discount_total: number | null
          discount_type: string | null
          discount_value: number | null
          naskladnene_at: string | null
          eu_plnenie: string | null
          intro_note: string | null
          language: string | null
          opravuje_id: string | null
          osobitna_uprava: string | null
          reverse_charge: boolean
          reverse_charge_type: string | null
          customer_id: string | null
          number_series_id: string | null
          samofakturacia: boolean
          samofakturacia_odoslana_at: string | null
          samofakturacia_poznamka: string | null
          samofakturacia_rozhodnutie_at: string | null
          samofakturacia_rozhodol: string | null
          samofakturacia_stav: string | null
          samofakturacia_token: string | null
          supplier_city: string | null
          supplier_country: string | null
          supplier_email: string | null
          supplier_street: string | null
          supplier_zip: string | null
          vat_amount_eur: number | null
          advance_invoice_id: string | null
          type: string
          rozuctovanie: Json | null
          kv_clenenie: string | null
          stredisko: string | null
          cinnost: string | null
          pohoda_rad: string | null
          int_poznamka: string | null
          pdf_token: string | null
          order_number: string | null
          delivery_note_number: string | null
          locked_at: string | null
          locked_by: string | null
          predmet_mailu: string | null
          stitky: string[]
          inbox_message_id: string | null
          vyuctovanie_id: string | null
          pohoda_verzia: number
          vehicle_id: string | null
          zauctovanie_zdroj: string | null
          zauctovanie_istota: number | null
          auto_uctovanie_navrh: Json | null
          auto_uctovanie_at: string | null
          doklado_id: string | null
          external_id: string | null
          odosielatel_mailu: string | null
          stav_id: string | null
          komentar: string | null
          prvy_export_at: string | null
          pocet_exportov: number
          export_cesta: string | null
          vratene_z_pohody_at: string | null
          oprava_zauctovania_at: string | null
          oprava_zauctovania_povodne: Json | null
          na_kontrolu_at: string | null
          odberatel_nesedi: Json | null
          odberatel_potvrdene_at: string | null
          odberatel_potvrdil: string | null
          vat_breakdown: Json | null
          rucne_upravene_at: string | null
          rucne_upravil: string | null
          na_kontrolu_dovod: string | null
          clenenie_zdroj: string | null
          kv_zdroj: string | null
          clenenie_auto_at: string | null
          rozpis_dph_potvrdeny: Json | null
          dph_rucna_odchylka: number | null
          dph_rucne_potvrdene_at: string | null
          dph_rucne_potvrdil: string | null
        }
        Insert: {
          subor_hash?: string | null
          pokladna_id?: string | null
          nahrane_at?: string | null
          naposledy_zauctoval?: string | null
          naposledy_zauctovane_at?: string | null
          exchange_rate_source?: string | null
          polozky_vypnute?: Json | null
          amount_total?: number
          amount_without_vat?: number
          company_id: string
          constant_symbol?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          deleted_at?: string | null
          due_date: string
          file_mime?: string | null
          file_path?: string | null
          file_size?: number | null
          id?: string
          invoice_number: string
          issue_date: string
          items?: Json | null
          job_id?: string | null
          note?: string | null
          payment_date?: string | null
          payment_method?: string | null
          pdf_url?: string | null
          received_date?: string
          source?: string
          specific_symbol?: string | null
          status?: string
          supplier_dic?: string | null
          supplier_iban?: string | null
          supplier_ic_dph?: string | null
          supplier_ico?: string | null
          supplier_name: string
          updated_at?: string
          variable_symbol?: string | null
          vat_amount?: number
          dph_rezim?: string | null
          delivery_date?: string | null
          datum_dph?: string | null
          odpocet?: boolean
          opravuje_cislo?: string | null
          exchange_rate?: number | null
          amount_without_vat_eur?: number | null
          pohoda_cislo?: string | null
          export_job_id?: string | null
          category?: string | null
          pohoda_predkontacia?: string | null
          pohoda_clenenie_dph?: string | null
          pravidlo_id?: string | null
          zauctovane_at?: string | null
          zauctoval?: string | null
          spracoval?: string | null
          spracovane_at?: string | null
          exported_at?: string | null
          povodna_splatnost?: string | null
          predlzenie_poznamka?: string | null
          predlzene_at?: string | null
          predlzil?: string | null
          advance_amount?: number | null
          discount_total?: number | null
          discount_type?: string | null
          discount_value?: number | null
          naskladnene_at?: string | null
          eu_plnenie?: string | null
          intro_note?: string | null
          language?: string | null
          opravuje_id?: string | null
          osobitna_uprava?: string | null
          reverse_charge?: boolean
          reverse_charge_type?: string | null
          customer_id?: string | null
          number_series_id?: string | null
          samofakturacia?: boolean
          samofakturacia_odoslana_at?: string | null
          samofakturacia_poznamka?: string | null
          samofakturacia_rozhodnutie_at?: string | null
          samofakturacia_rozhodol?: string | null
          samofakturacia_stav?: string | null
          samofakturacia_token?: string | null
          supplier_city?: string | null
          supplier_country?: string | null
          supplier_email?: string | null
          supplier_street?: string | null
          supplier_zip?: string | null
          vat_amount_eur?: number | null
          advance_invoice_id?: string | null
          type?: string
          rozuctovanie?: Json | null
          kv_clenenie?: string | null
          stredisko?: string | null
          cinnost?: string | null
          pohoda_rad?: string | null
          int_poznamka?: string | null
          pdf_token?: string | null
          order_number?: string | null
          delivery_note_number?: string | null
          locked_at?: string | null
          locked_by?: string | null
          predmet_mailu?: string | null
          stitky?: string[]
          inbox_message_id?: string | null
          vyuctovanie_id?: string | null
          pohoda_verzia?: number
          vehicle_id?: string | null
          zauctovanie_zdroj?: string | null
          zauctovanie_istota?: number | null
          auto_uctovanie_navrh?: Json | null
          auto_uctovanie_at?: string | null
          doklado_id?: string | null
          external_id?: string | null
          odosielatel_mailu?: string | null
          stav_id?: string | null
          komentar?: string | null
          prvy_export_at?: string | null
          pocet_exportov?: number
          export_cesta?: string | null
          vratene_z_pohody_at?: string | null
          oprava_zauctovania_at?: string | null
          oprava_zauctovania_povodne?: Json | null
          na_kontrolu_at?: string | null
          odberatel_nesedi?: Json | null
          odberatel_potvrdene_at?: string | null
          odberatel_potvrdil?: string | null
          vat_breakdown?: Json | null
          rucne_upravene_at?: string | null
          rucne_upravil?: string | null
          na_kontrolu_dovod?: string | null
          clenenie_zdroj?: string | null
          kv_zdroj?: string | null
          clenenie_auto_at?: string | null
          rozpis_dph_potvrdeny?: Json | null
          dph_rucna_odchylka?: number | null
          dph_rucne_potvrdene_at?: string | null
          dph_rucne_potvrdil?: string | null
        }
        Update: {
          subor_hash?: string | null
          pokladna_id?: string | null
          nahrane_at?: string | null
          naposledy_zauctoval?: string | null
          naposledy_zauctovane_at?: string | null
          exchange_rate_source?: string | null
          polozky_vypnute?: Json | null
          amount_total?: number
          amount_without_vat?: number
          company_id?: string
          constant_symbol?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          deleted_at?: string | null
          due_date?: string
          file_mime?: string | null
          file_path?: string | null
          file_size?: number | null
          id?: string
          invoice_number?: string
          issue_date?: string
          items?: Json | null
          job_id?: string | null
          note?: string | null
          payment_date?: string | null
          payment_method?: string | null
          pdf_url?: string | null
          received_date?: string
          source?: string
          specific_symbol?: string | null
          status?: string
          supplier_dic?: string | null
          supplier_iban?: string | null
          supplier_ic_dph?: string | null
          supplier_ico?: string | null
          supplier_name?: string
          updated_at?: string
          variable_symbol?: string | null
          vat_amount?: number
          dph_rezim?: string | null
          delivery_date?: string | null
          datum_dph?: string | null
          odpocet?: boolean
          opravuje_cislo?: string | null
          exchange_rate?: number | null
          amount_without_vat_eur?: number | null
          pohoda_cislo?: string | null
          export_job_id?: string | null
          category?: string | null
          pohoda_predkontacia?: string | null
          pohoda_clenenie_dph?: string | null
          pravidlo_id?: string | null
          zauctovane_at?: string | null
          zauctoval?: string | null
          spracoval?: string | null
          spracovane_at?: string | null
          exported_at?: string | null
          povodna_splatnost?: string | null
          predlzenie_poznamka?: string | null
          predlzene_at?: string | null
          predlzil?: string | null
          advance_amount?: number | null
          discount_total?: number | null
          discount_type?: string | null
          discount_value?: number | null
          naskladnene_at?: string | null
          eu_plnenie?: string | null
          intro_note?: string | null
          language?: string | null
          opravuje_id?: string | null
          osobitna_uprava?: string | null
          reverse_charge?: boolean
          reverse_charge_type?: string | null
          customer_id?: string | null
          number_series_id?: string | null
          samofakturacia?: boolean
          samofakturacia_odoslana_at?: string | null
          samofakturacia_poznamka?: string | null
          samofakturacia_rozhodnutie_at?: string | null
          samofakturacia_rozhodol?: string | null
          samofakturacia_stav?: string | null
          samofakturacia_token?: string | null
          supplier_city?: string | null
          supplier_country?: string | null
          supplier_email?: string | null
          supplier_street?: string | null
          supplier_zip?: string | null
          vat_amount_eur?: number | null
          advance_invoice_id?: string | null
          type?: string
          rozuctovanie?: Json | null
          kv_clenenie?: string | null
          stredisko?: string | null
          cinnost?: string | null
          pohoda_rad?: string | null
          int_poznamka?: string | null
          pdf_token?: string | null
          order_number?: string | null
          delivery_note_number?: string | null
          locked_at?: string | null
          locked_by?: string | null
          predmet_mailu?: string | null
          stitky?: string[]
          inbox_message_id?: string | null
          vyuctovanie_id?: string | null
          pohoda_verzia?: number
          vehicle_id?: string | null
          zauctovanie_zdroj?: string | null
          zauctovanie_istota?: number | null
          auto_uctovanie_navrh?: Json | null
          auto_uctovanie_at?: string | null
          doklado_id?: string | null
          external_id?: string | null
          odosielatel_mailu?: string | null
          stav_id?: string | null
          komentar?: string | null
          prvy_export_at?: string | null
          pocet_exportov?: number
          export_cesta?: string | null
          vratene_z_pohody_at?: string | null
          oprava_zauctovania_at?: string | null
          oprava_zauctovania_povodne?: Json | null
          na_kontrolu_at?: string | null
          odberatel_nesedi?: Json | null
          odberatel_potvrdene_at?: string | null
          odberatel_potvrdil?: string | null
          vat_breakdown?: Json | null
          rucne_upravene_at?: string | null
          rucne_upravil?: string | null
          na_kontrolu_dovod?: string | null
          clenenie_zdroj?: string | null
          kv_zdroj?: string | null
          clenenie_auto_at?: string | null
          rozpis_dph_potvrdeny?: Json | null
          dph_rucna_odchylka?: number | null
          dph_rucne_potvrdene_at?: string | null
          dph_rucne_potvrdil?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_invoices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_invoices_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_items: {
        Row: {
          created_at: string
          id: string
          name: string
          position: number
          purchase_order_id: string
          quantity: number
          received_quantity: number
          stock_item_id: string | null
          unit: string | null
          unit_price: number
          vat_rate: number
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          position?: number
          purchase_order_id: string
          quantity: number
          received_quantity?: number
          stock_item_id?: string | null
          unit?: string | null
          unit_price?: number
          vat_rate?: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          position?: number
          purchase_order_id?: string
          quantity?: number
          received_quantity?: number
          stock_item_id?: string | null
          unit?: string | null
          unit_price?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_items_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items_with_availability"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          currency: string
          expected_date: string | null
          id: string
          job_id: string | null
          note: string | null
          order_date: string
          order_number: string
          received_at: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["purchase_order_status"]
          supplier_id: string | null
          supplier_name: string | null
          updated_at: string
          warehouse_id: string | null
          number_series_id: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          currency?: string
          expected_date?: string | null
          id?: string
          job_id?: string | null
          note?: string | null
          order_date?: string
          order_number: string
          received_at?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["purchase_order_status"]
          supplier_id?: string | null
          supplier_name?: string | null
          updated_at?: string
          warehouse_id?: string | null
          number_series_id?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          expected_date?: string | null
          id?: string
          job_id?: string | null
          note?: string | null
          order_date?: string
          order_number?: string
          received_at?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["purchase_order_status"]
          supplier_id?: string | null
          supplier_name?: string | null
          updated_at?: string
          warehouse_id?: string | null
          number_series_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_email_logs: {
        Row: {
          company_id: string
          created_at: string
          error_message: string | null
          id: string
          message: string | null
          provider_message_id: string | null
          quote_id: string
          recipient_email: string
          sent_at: string | null
          status: string
          subject: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          error_message?: string | null
          id?: string
          message?: string | null
          provider_message_id?: string | null
          quote_id: string
          recipient_email: string
          sent_at?: string | null
          status?: string
          subject?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          error_message?: string | null
          id?: string
          message?: string | null
          provider_message_id?: string | null
          quote_id?: string
          recipient_email?: string
          sent_at?: string | null
          status?: string
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quote_email_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_email_logs_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_items: {
        Row: {
          prenesenie: boolean
          colny_kod: string | null
          hmotnost_kg: number | null
          krajina_povodu: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          position: number
          product_id: string | null
          quantity: number
          quote_id: string
          subtotal: number
          total: number
          unit: string
          unit_price: number
          vat_amount: number
          vat_rate: number
          discount_percent: number
        }
        Insert: {
          prenesenie?: boolean
          colny_kod?: string | null
          hmotnost_kg?: number | null
          krajina_povodu?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          position?: number
          product_id?: string | null
          quantity?: number
          quote_id: string
          subtotal?: number
          total?: number
          unit?: string
          unit_price?: number
          vat_amount?: number
          vat_rate?: number
          discount_percent?: number
        }
        Update: {
          prenesenie?: boolean
          colny_kod?: string | null
          hmotnost_kg?: number | null
          krajina_povodu?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          position?: number
          product_id?: string | null
          quantity?: number
          quote_id?: string
          subtotal?: number
          total?: number
          unit?: string
          unit_price?: number
          vat_amount?: number
          vat_rate?: number
          discount_percent?: number
        }
        Relationships: [
          {
            foreignKeyName: "quote_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_items_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      quotes: {
        Row: {
          customer_emaily_na_doklade: string[]
          company_id: string
          language: string | null
          converted_at: string | null
          converted_invoice_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          customer_city: string | null
          customer_country: string | null
          customer_dic: string | null
          customer_email: string | null
          customer_ic_dph: string | null
          customer_ico: string | null
          customer_id: string | null
          customer_name: string | null
          customer_street: string | null
          customer_zip: string | null
          deleted_at: string | null
          external_id: string | null
          id: string
          issue_date: string
          job_id: string | null
          notes: string | null
          pdf_url: string | null
          quote_number: string
          reserve_stock: boolean
          sent_at: string | null
          status: Database["public"]["Enums"]["quote_status"]
          subtotal: number
          total: number
          updated_at: string
          valid_until: string
          vat_total: number
          approval_token: string | null
          responded_at: string | null
          response_note: string | null
          discount_total: number
          discount_type: string | null
          discount_value: number
          number_series_id: string | null
        }
        Insert: {
          customer_emaily_na_doklade?: string[]
          company_id: string
          language?: string | null
          converted_at?: string | null
          converted_invoice_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_city?: string | null
          customer_country?: string | null
          customer_dic?: string | null
          customer_email?: string | null
          customer_ic_dph?: string | null
          customer_ico?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_street?: string | null
          customer_zip?: string | null
          deleted_at?: string | null
          external_id?: string | null
          id?: string
          issue_date?: string
          job_id?: string | null
          notes?: string | null
          pdf_url?: string | null
          quote_number: string
          reserve_stock?: boolean
          sent_at?: string | null
          status?: Database["public"]["Enums"]["quote_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          valid_until?: string
          vat_total?: number
          approval_token?: string | null
          responded_at?: string | null
          response_note?: string | null
          discount_total?: number
          discount_type?: string | null
          discount_value?: number
          number_series_id?: string | null
        }
        Update: {
          customer_emaily_na_doklade?: string[]
          company_id?: string
          language?: string | null
          converted_at?: string | null
          converted_invoice_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_city?: string | null
          customer_country?: string | null
          customer_dic?: string | null
          customer_email?: string | null
          customer_ic_dph?: string | null
          customer_ico?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_street?: string | null
          customer_zip?: string | null
          deleted_at?: string | null
          external_id?: string | null
          id?: string
          issue_date?: string
          job_id?: string | null
          notes?: string | null
          pdf_url?: string | null
          quote_number?: string
          reserve_stock?: boolean
          sent_at?: string | null
          status?: Database["public"]["Enums"]["quote_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          valid_until?: string
          vat_total?: number
          approval_token?: string | null
          responded_at?: string | null
          response_note?: string | null
          discount_total?: number
          discount_type?: string | null
          discount_value?: number
          number_series_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quotes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_converted_invoice_id_fkey"
            columns: ["converted_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_invoice_logs: {
        Row: {
          company_id: string
          created_at: string
          error_message: string | null
          id: string
          invoice_id: string | null
          recurring_invoice_id: string
          run_type: string
          status: string
        }
        Insert: {
          company_id: string
          created_at?: string
          error_message?: string | null
          id?: string
          invoice_id?: string | null
          recurring_invoice_id: string
          run_type?: string
          status?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          error_message?: string | null
          id?: string
          invoice_id?: string | null
          recurring_invoice_id?: string
          run_type?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_invoice_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_invoice_logs_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_invoice_logs_recurring_invoice_id_fkey"
            columns: ["recurring_invoice_id"]
            isOneToOne: false
            referencedRelation: "recurring_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_invoices: {
        Row: {
          active: boolean
          company_id: string
          language: string | null
          created_at: string
          created_by: string | null
          currency: string
          customer_city: string | null
          customer_country: string | null
          customer_dic: string | null
          customer_email: string | null
          customer_ic_dph: string | null
          customer_ico: string | null
          customer_id: string | null
          customer_name: string | null
          customer_street: string | null
          customer_zip: string | null
          deleted_at: string | null
          due_days: number
          frequency: Database["public"]["Enums"]["recurring_frequency"]
          id: string
          items: Json
          last_invoice_id: string | null
          last_run_at: string | null
          name: string
          next_run: string
          notes: string | null
          payment_method: string
          subtotal: number
          total: number
          updated_at: string
          vat_total: number
          intro_note: string | null
          number_series_id: string | null
        }
        Insert: {
          active?: boolean
          company_id: string
          language?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_city?: string | null
          customer_country?: string | null
          customer_dic?: string | null
          customer_email?: string | null
          customer_ic_dph?: string | null
          customer_ico?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_street?: string | null
          customer_zip?: string | null
          deleted_at?: string | null
          due_days?: number
          frequency: Database["public"]["Enums"]["recurring_frequency"]
          id?: string
          items?: Json
          last_invoice_id?: string | null
          last_run_at?: string | null
          name: string
          next_run: string
          notes?: string | null
          payment_method?: string
          subtotal?: number
          total?: number
          updated_at?: string
          vat_total?: number
          intro_note?: string | null
          number_series_id?: string | null
        }
        Update: {
          active?: boolean
          company_id?: string
          language?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_city?: string | null
          customer_country?: string | null
          customer_dic?: string | null
          customer_email?: string | null
          customer_ic_dph?: string | null
          customer_ico?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_street?: string | null
          customer_zip?: string | null
          deleted_at?: string | null
          due_days?: number
          frequency?: Database["public"]["Enums"]["recurring_frequency"]
          id?: string
          items?: Json
          last_invoice_id?: string | null
          last_run_at?: string | null
          name?: string
          next_run?: string
          notes?: string | null
          payment_method?: string
          subtotal?: number
          total?: number
          updated_at?: string
          vat_total?: number
          intro_note?: string | null
          number_series_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recurring_invoices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_invoices_last_invoice_id_fkey"
            columns: ["last_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_order_items: {
        Row: {
          created_at: string
          description: string | null
          id: string
          invoiced_quantity: number
          name: string
          position: number
          product_id: string | null
          quantity: number
          sales_order_id: string
          stock_item_id: string | null
          unit: string
          unit_price: number
          vat_rate: number
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          invoiced_quantity?: number
          name: string
          position?: number
          product_id?: string | null
          quantity: number
          sales_order_id: string
          stock_item_id?: string | null
          unit?: string
          unit_price?: number
          vat_rate?: number
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          invoiced_quantity?: number
          name?: string
          position?: number
          product_id?: string | null
          quantity?: number
          sales_order_id?: string
          stock_item_id?: string | null
          unit?: string
          unit_price?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_order_items_sales_order_id_fkey"
            columns: ["sales_order_id"]
            isOneToOne: false
            referencedRelation: "sales_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_order_items_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_order_items_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items_with_availability"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_orders: {
        Row: {
          company_id: string
          confirmed_at: string | null
          created_at: string
          created_by: string | null
          currency: string
          customer_email: string | null
          customer_ico: string | null
          customer_id: string | null
          customer_name: string | null
          customer_order_number: string | null
          deleted_at: string | null
          id: string
          job_id: string | null
          note: string | null
          order_date: string
          order_number: string
          quote_id: string | null
          requested_date: string | null
          reserve_stock: boolean
          status: Database["public"]["Enums"]["sales_order_status"]
          subtotal: number
          total: number
          updated_at: string
          vat_total: number
          number_series_id: string | null
        }
        Insert: {
          company_id: string
          confirmed_at?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_email?: string | null
          customer_ico?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_order_number?: string | null
          deleted_at?: string | null
          id?: string
          job_id?: string | null
          note?: string | null
          order_date?: string
          order_number: string
          quote_id?: string | null
          requested_date?: string | null
          reserve_stock?: boolean
          status?: Database["public"]["Enums"]["sales_order_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          vat_total?: number
          number_series_id?: string | null
        }
        Update: {
          company_id?: string
          confirmed_at?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_email?: string | null
          customer_ico?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_order_number?: string | null
          deleted_at?: string | null
          id?: string
          job_id?: string | null
          note?: string | null
          order_date?: string
          order_number?: string
          quote_id?: string | null
          requested_date?: string | null
          reserve_stock?: boolean
          status?: Database["public"]["Enums"]["sales_order_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          vat_total?: number
          number_series_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_orders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_orders_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_orders_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      seo_cache: {
        Row: {
          cache_key: string
          data: Json
          expires_at: string
          fetched_at: string
          id: string
        }
        Insert: {
          cache_key: string
          data: Json
          expires_at: string
          fetched_at?: string
          id?: string
        }
        Update: {
          cache_key?: string
          data?: Json
          expires_at?: string
          fetched_at?: string
          id?: string
        }
        Relationships: []
      }
      seo_pages: {
        Row: {
          canonical: string | null
          created_at: string
          description: string | null
          ga_measurement_id: string | null
          google_verification: string | null
          id: string
          og_description: string | null
          og_image: string | null
          og_title: string | null
          path: string
          priority: number | null
          robots: string | null
          title: string | null
          updated_at: string
        }
        Insert: {
          canonical?: string | null
          created_at?: string
          description?: string | null
          ga_measurement_id?: string | null
          google_verification?: string | null
          id?: string
          og_description?: string | null
          og_image?: string | null
          og_title?: string | null
          path: string
          priority?: number | null
          robots?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          canonical?: string | null
          created_at?: string
          description?: string | null
          ga_measurement_id?: string | null
          google_verification?: string | null
          id?: string
          og_description?: string | null
          og_image?: string | null
          og_title?: string | null
          path?: string
          priority?: number | null
          robots?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      stock_audit_logs: {
        Row: {
          action: string
          company_id: string
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: Json
          user_id: string | null
        }
        Insert: {
          action: string
          company_id: string
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: Json
          user_id?: string | null
        }
        Update: {
          action?: string
          company_id?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: Json
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_audit_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_categories: {
        Row: {
          color: string | null
          company_id: string
          created_at: string
          id: string
          name: string
          note: string | null
          updated_at: string
        }
        Insert: {
          color?: string | null
          company_id: string
          created_at?: string
          id?: string
          name: string
          note?: string | null
          updated_at?: string
        }
        Update: {
          color?: string | null
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          note?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_categories_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_items: {
        Row: {
          colny_kod: string | null
          hmotnost_kg: number | null
          krajina_povodu: string | null
          archived_at: string | null
          avg_purchase_price: number
          barcode: string | null
          category_id: string | null
          company_id: string
          created_at: string
          description: string | null
          id: string
          last_purchase_price: number | null
          last_purchase_currency: string | null
          last_purchase_price_currency: number | null
          location: string | null
          min_stock: number
          name_en: string | null
          optimal_stock: number
          photo_url: string | null
          product_id: string | null
          purchase_price: number
          sale_price: number
          sku: string | null
          supplier_id: string | null
          track_stock: boolean
          unit: string
          updated_at: string
          vat_rate: number
        }
        Insert: {
          colny_kod?: string | null
          hmotnost_kg?: number | null
          krajina_povodu?: string | null
          archived_at?: string | null
          avg_purchase_price?: number
          barcode?: string | null
          category_id?: string | null
          company_id: string
          created_at?: string
          description?: string | null
          id?: string
          last_purchase_price?: number | null
          last_purchase_currency?: string | null
          last_purchase_price_currency?: number | null
          location?: string | null
          min_stock?: number
          name_en?: string | null
          optimal_stock?: number
          photo_url?: string | null
          product_id?: string | null
          purchase_price?: number
          sale_price?: number
          sku?: string | null
          supplier_id?: string | null
          track_stock?: boolean
          unit?: string
          updated_at?: string
          vat_rate?: number
        }
        Update: {
          colny_kod?: string | null
          hmotnost_kg?: number | null
          krajina_povodu?: string | null
          archived_at?: string | null
          avg_purchase_price?: number
          barcode?: string | null
          category_id?: string | null
          company_id?: string
          created_at?: string
          description?: string | null
          id?: string
          last_purchase_price?: number | null
          last_purchase_currency?: string | null
          last_purchase_price_currency?: number | null
          location?: string | null
          min_stock?: number
          name_en?: string | null
          optimal_stock?: number
          photo_url?: string | null
          product_id?: string | null
          purchase_price?: number
          sale_price?: number
          sku?: string | null
          supplier_id?: string | null
          track_stock?: boolean
          unit?: string
          updated_at?: string
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "stock_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_items_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_levels: {
        Row: {
          company_id: string
          id: string
          quantity: number
          reserved_quantity: number
          stock_item_id: string
          updated_at: string
          warehouse_id: string
        }
        Insert: {
          company_id: string
          id?: string
          quantity?: number
          reserved_quantity?: number
          stock_item_id: string
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          company_id?: string
          id?: string
          quantity?: number
          reserved_quantity?: number
          stock_item_id?: string
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_levels_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_levels_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_levels_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items_with_availability"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_levels_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          currency: string | null
          exchange_rate: number | null
          exchange_rate_date: string | null
          exchange_rate_source: string | null
          id: string
          job_id: string | null
          note: string | null
          quantity: number
          reference_id: string | null
          reference_item_id: string | null
          reference_type: string | null
          reversed_movement_id: string | null
          side_costs_total: number | null
          source_document_id: string | null
          source_document_type: string | null
          stock_item_id: string
          total_value: number
          type: Database["public"]["Enums"]["stock_movement_type"]
          unit_cost: number | null
          unit_price_currency: number | null
          unit_price: number
          warehouse_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          currency?: string | null
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          id?: string
          job_id?: string | null
          note?: string | null
          quantity: number
          reference_id?: string | null
          reference_item_id?: string | null
          reference_type?: string | null
          reversed_movement_id?: string | null
          side_costs_total?: number | null
          source_document_id?: string | null
          source_document_type?: string | null
          stock_item_id: string
          total_value?: number
          type: Database["public"]["Enums"]["stock_movement_type"]
          unit_cost?: number | null
          unit_price_currency?: number | null
          unit_price?: number
          warehouse_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency?: string | null
          exchange_rate?: number | null
          exchange_rate_date?: string | null
          exchange_rate_source?: string | null
          id?: string
          job_id?: string | null
          note?: string | null
          quantity?: number
          reference_id?: string | null
          reference_item_id?: string | null
          reference_type?: string | null
          reversed_movement_id?: string | null
          side_costs_total?: number | null
          source_document_id?: string | null
          source_document_type?: string | null
          stock_item_id?: string
          total_value?: number
          type?: Database["public"]["Enums"]["stock_movement_type"]
          unit_cost?: number | null
          unit_price_currency?: number | null
          unit_price?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_reversed_movement_id_fkey"
            columns: ["reversed_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items_with_availability"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_reservations: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          note: string | null
          quantity: number
          source_document_id: string | null
          source_document_type: string
          status: string
          stock_item_id: string
          updated_at: string
          warehouse_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          note?: string | null
          quantity: number
          source_document_id?: string | null
          source_document_type: string
          status?: string
          stock_item_id: string
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          note?: string | null
          quantity?: number
          source_document_id?: string | null
          source_document_type?: string
          status?: string
          stock_item_id?: string
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_reservations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_reservations_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_reservations_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items_with_availability"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_reservations_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfer_items: {
        Row: {
          created_at: string
          id: string
          quantity: number
          source_stock_item_id: string
          target_stock_item_id: string | null
          transfer_id: string
          unit_price: number
        }
        Insert: {
          created_at?: string
          id?: string
          quantity: number
          source_stock_item_id: string
          target_stock_item_id?: string | null
          transfer_id: string
          unit_price?: number
        }
        Update: {
          created_at?: string
          id?: string
          quantity?: number
          source_stock_item_id?: string
          target_stock_item_id?: string | null
          transfer_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfer_items_source_stock_item_id_fkey"
            columns: ["source_stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_items_source_stock_item_id_fkey"
            columns: ["source_stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items_with_availability"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_items_target_stock_item_id_fkey"
            columns: ["target_stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_items_target_stock_item_id_fkey"
            columns: ["target_stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items_with_availability"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfers: {
        Row: {
          company_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          status: Database["public"]["Enums"]["stock_transfer_status"]
          target_company_id: string | null
          updated_at: string
          warehouse_from_id: string
          warehouse_to_id: string | null
        }
        Insert: {
          company_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          status?: Database["public"]["Enums"]["stock_transfer_status"]
          target_company_id?: string | null
          updated_at?: string
          warehouse_from_id: string
          warehouse_to_id?: string | null
        }
        Update: {
          company_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          status?: Database["public"]["Enums"]["stock_transfer_status"]
          target_company_id?: string | null
          updated_at?: string
          warehouse_from_id?: string
          warehouse_to_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_target_company_id_fkey"
            columns: ["target_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_warehouse_from_id_fkey"
            columns: ["warehouse_from_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_warehouse_to_id_fkey"
            columns: ["warehouse_to_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          accountant_seats: number
          active: boolean
          api_enabled: boolean
          audit_log_enabled: boolean
          bank_matching_enabled: boolean
          company_limit: number | null
          created_at: string
          efaktura_enabled: boolean
          id: string
          import_enabled: boolean
          invoice_limit: number | null
          name: string
          price_monthly_cents: number | null
          priority_support: boolean
          recurring_enabled: boolean
          slug: string
          sort_order: number
          updated_at: string
          user_limit: number | null
          webhooks_enabled: boolean
        }
        Insert: {
          accountant_seats?: number
          active?: boolean
          api_enabled?: boolean
          audit_log_enabled?: boolean
          bank_matching_enabled?: boolean
          company_limit?: number | null
          created_at?: string
          efaktura_enabled?: boolean
          id?: string
          import_enabled?: boolean
          invoice_limit?: number | null
          name: string
          price_monthly_cents?: number | null
          priority_support?: boolean
          recurring_enabled?: boolean
          slug: string
          sort_order?: number
          updated_at?: string
          user_limit?: number | null
          webhooks_enabled?: boolean
        }
        Update: {
          accountant_seats?: number
          active?: boolean
          api_enabled?: boolean
          audit_log_enabled?: boolean
          bank_matching_enabled?: boolean
          company_limit?: number | null
          created_at?: string
          efaktura_enabled?: boolean
          id?: string
          import_enabled?: boolean
          invoice_limit?: number | null
          name?: string
          price_monthly_cents?: number | null
          priority_support?: boolean
          recurring_enabled?: boolean
          slug?: string
          sort_order?: number
          updated_at?: string
          user_limit?: number | null
          webhooks_enabled?: boolean
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          billing_suspended: boolean
          cancel_at_period_end: boolean
          company_id: string
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          external_subscription_id: string | null
          gopay_payment_id: string | null
          gopay_subscription_id: string | null
          id: string
          free_forever: boolean
          is_post_trial_free: boolean
          last_renewal_at: string | null
          last_renewal_error: string | null
          monthly_price_cents: number | null
          next_billing_at: string | null
          payment_provider: string | null
          plan: string
          plan_id: string | null
          renewal_attempts: number
          renewal_reminder_sent_at: string | null
          status: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at: string | null
          trial_reminder_sent_at: string | null
          updated_at: string
        }
        Insert: {
          billing_suspended?: boolean
          cancel_at_period_end?: boolean
          company_id: string
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          external_subscription_id?: string | null
          gopay_payment_id?: string | null
          gopay_subscription_id?: string | null
          id?: string
          free_forever?: boolean
          is_post_trial_free?: boolean
          last_renewal_at?: string | null
          last_renewal_error?: string | null
          monthly_price_cents?: number | null
          next_billing_at?: string | null
          payment_provider?: string | null
          renewal_attempts?: number
          renewal_reminder_sent_at?: string | null
          plan?: string
          plan_id?: string | null
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at?: string | null
          trial_reminder_sent_at?: string | null
          updated_at?: string
        }
        Update: {
          billing_suspended?: boolean
          cancel_at_period_end?: boolean
          company_id?: string
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          external_subscription_id?: string | null
          gopay_payment_id?: string | null
          gopay_subscription_id?: string | null
          id?: string
          free_forever?: boolean
          is_post_trial_free?: boolean
          last_renewal_at?: string | null
          last_renewal_error?: string | null
          monthly_price_cents?: number | null
          next_billing_at?: string | null
          payment_provider?: string | null
          renewal_attempts?: number
          renewal_reminder_sent_at?: string | null
          plan?: string
          plan_id?: string | null
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at?: string | null
          trial_reminder_sent_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      tesla_connections: {
        Row: {
          company_id: string
          created_at: string
          enabled: boolean
          encrypted_access_token: string | null
          encrypted_refresh_token: string | null
          error_message: string | null
          id: string
          last_sync_at: string | null
          sync_status: string | null
          tesla_account_email: string | null
          token_expires_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          enabled?: boolean
          encrypted_access_token?: string | null
          encrypted_refresh_token?: string | null
          error_message?: string | null
          id?: string
          last_sync_at?: string | null
          sync_status?: string | null
          tesla_account_email?: string | null
          token_expires_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          enabled?: boolean
          encrypted_access_token?: string | null
          encrypted_refresh_token?: string | null
          error_message?: string | null
          id?: string
          last_sync_at?: string | null
          sync_status?: string | null
          tesla_account_email?: string | null
          token_expires_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tesla_connections_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      tesla_sync_logs: {
        Row: {
          company_id: string
          created_at: string
          id: string
          message: string | null
          raw_response: Json | null
          status: string
          sync_type: string
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          message?: string | null
          raw_response?: Json | null
          status: string
          sync_type: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          message?: string | null
          raw_response?: Json | null
          status?: string
          sync_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "tesla_sync_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      tesla_vehicle_links: {
        Row: {
          company_id: string
          created_at: string
          faktero_vehicle_id: string | null
          id: string
          last_synced_at: string | null
          tesla_display_name: string | null
          tesla_license_plate: string | null
          tesla_vehicle_id: string
          tesla_vin: string | null
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          faktero_vehicle_id?: string | null
          id?: string
          last_synced_at?: string | null
          tesla_display_name?: string | null
          tesla_license_plate?: string | null
          tesla_vehicle_id: string
          tesla_vin?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          faktero_vehicle_id?: string | null
          id?: string
          last_synced_at?: string | null
          tesla_display_name?: string | null
          tesla_license_plate?: string | null
          tesla_vehicle_id?: string
          tesla_vin?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tesla_vehicle_links_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tesla_vehicle_links_faktero_vehicle_id_fkey"
            columns: ["faktero_vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      tesla_vehicle_snapshots: {
        Row: {
          captured_at: string
          company_id: string
          created_at: string
          drive_state: Json | null
          faktero_vehicle_id: string | null
          id: string
          latitude: number | null
          longitude: number | null
          odometer_km: number | null
          raw_data: Json | null
          shift_state: string | null
          tesla_connection_id: string | null
          tesla_vehicle_id: string
        }
        Insert: {
          captured_at?: string
          company_id: string
          created_at?: string
          drive_state?: Json | null
          faktero_vehicle_id?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          odometer_km?: number | null
          raw_data?: Json | null
          shift_state?: string | null
          tesla_connection_id?: string | null
          tesla_vehicle_id: string
        }
        Update: {
          captured_at?: string
          company_id?: string
          created_at?: string
          drive_state?: Json | null
          faktero_vehicle_id?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          odometer_km?: number | null
          raw_data?: Json | null
          shift_state?: string | null
          tesla_connection_id?: string | null
          tesla_vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tesla_vehicle_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tesla_vehicle_snapshots_faktero_vehicle_id_fkey"
            columns: ["faktero_vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tesla_vehicle_snapshots_tesla_connection_id_fkey"
            columns: ["tesla_connection_id"]
            isOneToOne: false
            referencedRelation: "tesla_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      trips: {
        Row: {
          average_speed_kmh: number | null
          classification: string
          company_id: string
          created_at: string
          created_by: string | null
          customer_id: string | null
          customer_name: string | null
          distance_km: number
          driver_name: string | null
          duration_seconds: number | null
          end_location: string | null
          end_odometer: number
          end_time: string | null
          external_id: string | null
          external_source: string | null
          fuel_consumption: number | null
          fuel_price: number | null
          id: string
          imported_at: string | null
          job_id: string | null
          max_speed_kmh: number | null
          note: string | null
          purpose: string | null
          raw_provider_data: Json | null
          route: string | null
          start_location: string | null
          start_odometer: number
          start_time: string | null
          trip_date: string
          updated_at: string
          vehicle_id: string
          doplnenie_pokusy: number
          doplnenie_skusane_at: string | null
        }
        Insert: {
          average_speed_kmh?: number | null
          classification?: string
          company_id: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_name?: string | null
          distance_km: number
          driver_name?: string | null
          duration_seconds?: number | null
          end_location?: string | null
          end_odometer: number
          end_time?: string | null
          external_id?: string | null
          external_source?: string | null
          fuel_consumption?: number | null
          fuel_price?: number | null
          id?: string
          imported_at?: string | null
          job_id?: string | null
          max_speed_kmh?: number | null
          note?: string | null
          purpose?: string | null
          raw_provider_data?: Json | null
          route?: string | null
          start_location?: string | null
          start_odometer: number
          start_time?: string | null
          trip_date: string
          updated_at?: string
          vehicle_id: string
          doplnenie_pokusy?: number
          doplnenie_skusane_at?: string | null
        }
        Update: {
          average_speed_kmh?: number | null
          classification?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_name?: string | null
          distance_km?: number
          driver_name?: string | null
          duration_seconds?: number | null
          end_location?: string | null
          end_odometer?: number
          end_time?: string | null
          external_id?: string | null
          external_source?: string | null
          fuel_consumption?: number | null
          fuel_price?: number | null
          id?: string
          imported_at?: string | null
          job_id?: string | null
          max_speed_kmh?: number | null
          note?: string | null
          purpose?: string | null
          raw_provider_data?: Json | null
          route?: string | null
          start_location?: string | null
          start_odometer?: number
          start_time?: string | null
          trip_date?: string
          updated_at?: string
          vehicle_id?: string
          doplnenie_pokusy?: number
          doplnenie_skusane_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trips_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trips_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trips_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trips_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          active: boolean
          company_id: string
          consumption_l_100km: number | null
          created_at: string
          fuel_type: string | null
          id: string
          initial_odometer: number
          license_plate: string | null
          name: string
          updated_at: string
          vehicle_type: string | null
          vin: string | null
          znacka: string | null
          model: string | null
          rok_vyroby: number | null
          datum_prvej_evidencie: string | null
          farba: string | null
          kategoria: string | null
          objem_cm3: number | null
          vykon_kw: number | null
          celkova_hmotnost_kg: number | null
          pocet_miest: number | null
          vlastnictvo: string | null
          vlastnik_nazov: string | null
          vlastnik_ico: string | null
          drzitel_nazov: string | null
          financing_contract_id: string | null
          datum_obstarania: string | null
          obstaravacia_cena: number | null
          pouzitie: string | null
          odpocet_dph: string | null
          vodic: string | null
          stk_do: string | null
          ek_do: string | null
          pzp_poistovna: string | null
          pzp_cislo: string | null
          pzp_do: string | null
          havarijne_poistovna: string | null
          havarijne_cislo: string | null
          havarijne_do: string | null
          dialnicna_znamka_do: string | null
          servis_datum: string | null
          servis_km: number | null
          dmv: boolean
          poznamka: string | null
          vyradene_dna: string | null
        }
        Insert: {
          active?: boolean
          company_id: string
          consumption_l_100km?: number | null
          created_at?: string
          fuel_type?: string | null
          id?: string
          initial_odometer?: number
          license_plate?: string | null
          name: string
          updated_at?: string
          vehicle_type?: string | null
          vin?: string | null
          znacka?: string | null
          model?: string | null
          rok_vyroby?: number | null
          datum_prvej_evidencie?: string | null
          farba?: string | null
          kategoria?: string | null
          objem_cm3?: number | null
          vykon_kw?: number | null
          celkova_hmotnost_kg?: number | null
          pocet_miest?: number | null
          vlastnictvo?: string | null
          vlastnik_nazov?: string | null
          vlastnik_ico?: string | null
          drzitel_nazov?: string | null
          financing_contract_id?: string | null
          datum_obstarania?: string | null
          obstaravacia_cena?: number | null
          pouzitie?: string | null
          odpocet_dph?: string | null
          vodic?: string | null
          stk_do?: string | null
          ek_do?: string | null
          pzp_poistovna?: string | null
          pzp_cislo?: string | null
          pzp_do?: string | null
          havarijne_poistovna?: string | null
          havarijne_cislo?: string | null
          havarijne_do?: string | null
          dialnicna_znamka_do?: string | null
          servis_datum?: string | null
          servis_km?: number | null
          dmv?: boolean
          poznamka?: string | null
          vyradene_dna?: string | null
        }
        Update: {
          active?: boolean
          company_id?: string
          consumption_l_100km?: number | null
          created_at?: string
          fuel_type?: string | null
          id?: string
          initial_odometer?: number
          license_plate?: string | null
          name?: string
          updated_at?: string
          vehicle_type?: string | null
          vin?: string | null
          znacka?: string | null
          model?: string | null
          rok_vyroby?: number | null
          datum_prvej_evidencie?: string | null
          farba?: string | null
          kategoria?: string | null
          objem_cm3?: number | null
          vykon_kw?: number | null
          celkova_hmotnost_kg?: number | null
          pocet_miest?: number | null
          vlastnictvo?: string | null
          vlastnik_nazov?: string | null
          vlastnik_ico?: string | null
          drzitel_nazov?: string | null
          financing_contract_id?: string | null
          datum_obstarania?: string | null
          obstaravacia_cena?: number | null
          pouzitie?: string | null
          odpocet_dph?: string | null
          vodic?: string | null
          stk_do?: string | null
          ek_do?: string | null
          pzp_poistovna?: string | null
          pzp_cislo?: string | null
          pzp_do?: string | null
          havarijne_poistovna?: string | null
          havarijne_cislo?: string | null
          havarijne_do?: string | null
          dialnicna_znamka_do?: string | null
          servis_datum?: string | null
          servis_km?: number | null
          dmv?: boolean
          poznamka?: string | null
          vyradene_dna?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      vies_checks: {
        Row: {
          adresa: string | null
          chyba: string | null
          company_id: string
          customer_id: string | null
          ic_dph: string
          id: string
          nazov: string | null
          overene_at: string
          overil: string | null
          platne: boolean
          potvrdenie: string | null
        }
        Insert: {
          adresa?: string | null
          chyba?: string | null
          company_id: string
          customer_id?: string | null
          ic_dph: string
          id?: string
          nazov?: string | null
          overene_at?: string
          overil?: string | null
          platne: boolean
          potvrdenie?: string | null
        }
        Update: {
          adresa?: string | null
          chyba?: string | null
          company_id?: string
          customer_id?: string | null
          ic_dph?: string
          id?: string
          nazov?: string | null
          overene_at?: string
          overil?: string | null
          platne?: boolean
          potvrdenie?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vies_checks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouses: {
        Row: {
          active: boolean
          address: string | null
          company_id: string
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          address?: string | null
          company_id: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          address?: string | null
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_delivery_logs: {
        Row: {
          attempt_count: number
          company_id: string
          created_at: string
          duration_ms: number | null
          error_message: string | null
          event_type: string
          id: string
          payload: Json | null
          response_body: string | null
          response_status: number | null
          status: string
          webhook_id: string
          next_attempt_at: string | null
          sending_until: string | null
          last_attempt_at: string | null
        }
        Insert: {
          attempt_count?: number
          company_id: string
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          event_type: string
          id?: string
          payload?: Json | null
          response_body?: string | null
          response_status?: number | null
          status?: string
          webhook_id: string
          next_attempt_at?: string | null
          sending_until?: string | null
          last_attempt_at?: string | null
        }
        Update: {
          attempt_count?: number
          company_id?: string
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          event_type?: string
          id?: string
          payload?: Json | null
          response_body?: string | null
          response_status?: number | null
          status?: string
          webhook_id?: string
          next_attempt_at?: string | null
          sending_until?: string | null
          last_attempt_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "webhook_delivery_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "webhook_delivery_logs_webhook_id_fkey"
            columns: ["webhook_id"]
            isOneToOne: false
            referencedRelation: "webhooks"
            referencedColumns: ["id"]
          },
        ]
      }
      vat_reports: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          data: Json
          druh: string
          id: string
          mesiac: number | null
          podane_at: string | null
          rok: number
          stvrtrok: number | null
          typ: string
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          data?: Json
          druh: string
          id?: string
          mesiac?: number | null
          podane_at?: string | null
          rok: number
          stvrtrok?: number | null
          typ?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          data?: Json
          druh?: string
          id?: string
          mesiac?: number | null
          podane_at?: string | null
          rok?: number
          stvrtrok?: number | null
          typ?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vat_reports_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_logs: {
        Row: {
          company_id: string
          created_at: string
          event: string
          id: string
          payload: Json | null
          response: string | null
          status: number | null
          webhook_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          event: string
          id?: string
          payload?: Json | null
          response?: string | null
          status?: number | null
          webhook_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          event?: string
          id?: string
          payload?: Json | null
          response?: string | null
          status?: number | null
          webhook_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhook_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "webhook_logs_webhook_id_fkey"
            columns: ["webhook_id"]
            isOneToOne: false
            referencedRelation: "webhooks"
            referencedColumns: ["id"]
          },
        ]
      }
      webhooks: {
        Row: {
          active: boolean
          company_id: string
          created_at: string
          events: string[]
          id: string
          secret: string | null
          url: string
        }
        Insert: {
          active?: boolean
          company_id: string
          created_at?: string
          events?: string[]
          id?: string
          secret?: string | null
          url: string
        }
        Update: {
          active?: boolean
          company_id?: string
          created_at?: string
          events?: string[]
          id?: string
          secret?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhooks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      efaktura_pds_odmietnute: {
        Row: {
          chyba: string | null
          dovod: string
          firmy: Json
          id: string
          ip: string | null
          overene: boolean
          prijate_at: string
        }
        Insert: {
          chyba?: string | null
          dovod: string
          firmy?: Json
          id?: string
          ip?: string | null
          overene?: boolean
          prijate_at?: string
        }
        Update: {
          chyba?: string | null
          dovod?: string
          firmy?: Json
          id?: string
          ip?: string | null
          overene?: boolean
          prijate_at?: string
        }
        Relationships: []
      }
      efaktura_odosielanie_ziadosti: {
        Row: {
          id: string
          company_id: string
          pds_ziadost_id: string | null
          dic: string
          customer_ref: string
          pokus: number
          relationship_mode: string
          contact_email: string | null
          prijem_poskytovatel: string | null
          stav: string
          epostak_request_id: string | null
          epostak_stav: string | null
          next_action: string | null
          client_message_sk: string | null
          payer_mode: string | null
          epostak_firm_id: string | null
          kluc_id: string | null
          kluc_client_id: string | null
          kluc_sifrovany: string | null
          kluc_chyba: string | null
          kluc_pokusov: number
          chyba: string | null
          pokusov: number
          posledna_udalost_id: string | null
          oznamenie_odoslane_at: string | null
          vytvoril: string | null
          vytvorene_at: string
          aktualizovane_at: string
          aktivovane_at: string | null
        }
        Insert: {
          id?: string
          company_id: string
          pds_ziadost_id?: string | null
          dic: string
          customer_ref: string
          pokus?: number
          relationship_mode?: string
          contact_email?: string | null
          prijem_poskytovatel?: string | null
          stav?: string
          epostak_request_id?: string | null
          epostak_stav?: string | null
          next_action?: string | null
          client_message_sk?: string | null
          payer_mode?: string | null
          epostak_firm_id?: string | null
          kluc_id?: string | null
          kluc_client_id?: string | null
          kluc_sifrovany?: string | null
          kluc_chyba?: string | null
          kluc_pokusov?: number
          chyba?: string | null
          pokusov?: number
          posledna_udalost_id?: string | null
          oznamenie_odoslane_at?: string | null
          vytvoril?: string | null
          vytvorene_at?: string
          aktualizovane_at?: string
          aktivovane_at?: string | null
        }
        Update: {
          id?: string
          company_id?: string
          pds_ziadost_id?: string | null
          dic?: string
          customer_ref?: string
          pokus?: number
          relationship_mode?: string
          contact_email?: string | null
          prijem_poskytovatel?: string | null
          stav?: string
          epostak_request_id?: string | null
          epostak_stav?: string | null
          next_action?: string | null
          client_message_sk?: string | null
          payer_mode?: string | null
          epostak_firm_id?: string | null
          kluc_id?: string | null
          kluc_client_id?: string | null
          kluc_sifrovany?: string | null
          kluc_chyba?: string | null
          kluc_pokusov?: number
          chyba?: string | null
          pokusov?: number
          posledna_udalost_id?: string | null
          oznamenie_odoslane_at?: string | null
          vytvoril?: string | null
          vytvorene_at?: string
          aktualizovane_at?: string
          aktivovane_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "efaktura_odosielanie_ziadosti_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      efaktura_epostak_nastavenie: {
        Row: {
          kluc: string
          url: string | null
          udalosti: string[]
          tajomstvo_sifrovane: string | null
          chyba: string | null
          aktualizovane_at: string
        }
        Insert: {
          kluc: string
          url?: string | null
          udalosti?: string[]
          tajomstvo_sifrovane?: string | null
          chyba?: string | null
          aktualizovane_at?: string
        }
        Update: {
          kluc?: string
          url?: string | null
          udalosti?: string[]
          tajomstvo_sifrovane?: string | null
          chyba?: string | null
          aktualizovane_at?: string
        }
        Relationships: []
      }
      efaktura_pds_ziadosti: {
        Row: {
          id: string
          prijate_at: string
          vytvorene_fs: string | null
          dic: string
          nazov: string | null
          email: string | null
          telefon: string | null
          token_sifrovany: string | null
          via: string | null
          token_odtlacok: string
          stav: string
          company_id: string | null
          epostak_operacia_id: string | null
          epostak_firm_id: string | null
          peppol_id: string | null
          chyba: string | null
          pokusov: number
          podpis_overeny: boolean
          posledny_pokus_at: string | null
          pozvanka_odoslana_at: string | null
          ip: string | null
          migracny_kod_sifrovany: string | null
          migracia_at: string | null
          cudzi_poskytovatel: string | null
        }
        Insert: {
          id?: string
          prijate_at?: string
          vytvorene_fs?: string | null
          dic: string
          nazov?: string | null
          email?: string | null
          telefon?: string | null
          token_sifrovany?: string | null
          via?: string | null
          token_odtlacok: string
          stav?: string
          company_id?: string | null
          epostak_operacia_id?: string | null
          epostak_firm_id?: string | null
          peppol_id?: string | null
          chyba?: string | null
          pokusov?: number
          podpis_overeny?: boolean
          posledny_pokus_at?: string | null
          pozvanka_odoslana_at?: string | null
          ip?: string | null
          migracny_kod_sifrovany?: string | null
          migracia_at?: string | null
          cudzi_poskytovatel?: string | null
        }
        Update: {
          id?: string
          prijate_at?: string
          vytvorene_fs?: string | null
          dic?: string
          nazov?: string | null
          email?: string | null
          telefon?: string | null
          token_sifrovany?: string | null
          via?: string | null
          token_odtlacok?: string
          stav?: string
          company_id?: string | null
          epostak_operacia_id?: string | null
          epostak_firm_id?: string | null
          peppol_id?: string | null
          chyba?: string | null
          pokusov?: number
          podpis_overeny?: boolean
          posledny_pokus_at?: string | null
          pozvanka_odoslana_at?: string | null
          ip?: string | null
          migracny_kod_sifrovany?: string | null
          migracia_at?: string | null
          cudzi_poskytovatel?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "efaktura_pds_ziadosti_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      efaktura_webhooky: {
        Row: {
          company_id: string
          epostak_firm_id: string
          webhook_id: string | null
          tajomstvo_sifrovane: string | null
          stav: string
          chyba: string | null
          vytvorene_at: string
          posledna_udalost_at: string | null
        }
        Insert: {
          company_id: string
          epostak_firm_id: string
          webhook_id?: string | null
          tajomstvo_sifrovane?: string | null
          stav?: string
          chyba?: string | null
          vytvorene_at?: string
          posledna_udalost_at?: string | null
        }
        Update: {
          company_id?: string
          epostak_firm_id?: string
          webhook_id?: string | null
          tajomstvo_sifrovane?: string | null
          stav?: string
          chyba?: string | null
          vytvorene_at?: string
          posledna_udalost_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "efaktura_webhooky_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      firma_smtp: {
        Row: {
          company_id: string
          aktivne: boolean
          host: string
          port: number
          zabezpecenie: string
          pouzivatel: string | null
          heslo_sifrovane: string | null
          od_email: string
          od_meno: string | null
          overene_at: string | null
          posledna_chyba: string | null
          posledna_chyba_at: string | null
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          company_id: string
          aktivne?: boolean
          host: string
          port?: number
          zabezpecenie?: string
          pouzivatel?: string | null
          heslo_sifrovane?: string | null
          od_email: string
          od_meno?: string | null
          overene_at?: string | null
          posledna_chyba?: string | null
          posledna_chyba_at?: string | null
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          aktivne?: boolean
          host?: string
          port?: number
          zabezpecenie?: string
          pouzivatel?: string | null
          heslo_sifrovane?: string | null
          od_email?: string
          od_meno?: string | null
          overene_at?: string | null
          posledna_chyba?: string | null
          posledna_chyba_at?: string | null
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "firma_smtp_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      historia_dokladov: {
        Row: {
          id: string
          company_id: string
          agenda: string
          doklad_id: string
          pole: string
          pred: Json | null
          po: Json | null
          kto: string | null
          kto_popis: string | null
          kto_typ: string | null
          kedy: string
        }
        Insert: {
          id?: string
          company_id: string
          agenda: string
          doklad_id: string
          pole: string
          pred?: Json | null
          po?: Json | null
          kto?: string | null
          kto_popis?: string | null
          kto_typ?: string | null
          kedy?: string
        }
        Update: {
          id?: string
          company_id?: string
          agenda?: string
          doklad_id?: string
          pole?: string
          pred?: Json | null
          po?: Json | null
          kto?: string | null
          kto_popis?: string | null
          kto_typ?: string | null
          kedy?: string
        }
        Relationships: [
          {
            foreignKeyName: "historia_dokladov_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      komentare_dokladov: {
        Row: {
          id: string
          company_id: string
          agenda: string
          doklad_id: string
          user_id: string
          text: string
          upozornit: string[]
          vyriesili: string[]
          created_at: string
        }
        Insert: {
          id?: string
          company_id: string
          agenda: string
          doklad_id: string
          user_id?: string
          text: string
          upozornit?: string[]
          vyriesili?: string[]
          created_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          agenda?: string
          doklad_id?: string
          user_id?: string
          text?: string
          upozornit?: string[]
          vyriesili?: string[]
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "komentare_dokladov_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      podpora_poziadavky: {
        Row: {
          id: string
          cislo: number
          user_id: string | null
          company_id: string | null
          email: string
          meno: string | null
          predmet: string
          kategoria: string
          stav: string
          zdroj: string
          url: string | null
          user_agent: string | null
          posledna_sprava_at: string
          posledna_od: string
          zakaznik_videl_at: string | null
          podpora_videla_at: string | null
          created_at: string
          updated_at: string
          odpoved_token: string
          telegram_chat_id: number | null
          whatsapp_chat_id: string | null
        }
        Insert: {
          id?: string
          cislo?: number
          user_id?: string | null
          company_id?: string | null
          email: string
          meno?: string | null
          predmet: string
          kategoria?: string
          stav?: string
          zdroj?: string
          url?: string | null
          user_agent?: string | null
          posledna_sprava_at?: string
          posledna_od?: string
          zakaznik_videl_at?: string | null
          podpora_videla_at?: string | null
          created_at?: string
          updated_at?: string
          odpoved_token?: string
          telegram_chat_id?: number | null
          whatsapp_chat_id?: string | null
        }
        Update: {
          id?: string
          cislo?: number
          user_id?: string | null
          company_id?: string | null
          email?: string
          meno?: string | null
          predmet?: string
          kategoria?: string
          stav?: string
          zdroj?: string
          url?: string | null
          user_agent?: string | null
          posledna_sprava_at?: string
          posledna_od?: string
          zakaznik_videl_at?: string | null
          podpora_videla_at?: string | null
          created_at?: string
          updated_at?: string
          odpoved_token?: string
          telegram_chat_id?: number | null
          whatsapp_chat_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "podpora_poziadavky_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      podpora_spravy: {
        Row: {
          id: string
          poziadavka_id: string
          autor_id: string | null
          od_podpory: boolean
          interna: boolean
          text: string
          created_at: string
          provider_email_id: string | null
          cez_email: boolean
        }
        Insert: {
          id?: string
          poziadavka_id: string
          autor_id?: string | null
          od_podpory?: boolean
          interna?: boolean
          text: string
          created_at?: string
          provider_email_id?: string | null
          cez_email?: boolean
        }
        Update: {
          id?: string
          poziadavka_id?: string
          autor_id?: string | null
          od_podpory?: boolean
          interna?: boolean
          text?: string
          created_at?: string
          provider_email_id?: string | null
          cez_email?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "podpora_spravy_poziadavka_id_fkey"
            columns: ["poziadavka_id"]
            isOneToOne: false
            referencedRelation: "podpora_poziadavky"
            referencedColumns: ["id"]
          }
        ]
      }
      pravidla_uctovania: {
        Row: {
          id: string
          company_id: string
          nazov: string
          poradie: number
          aktivne: boolean
          dodavatel_ico: string | null
          dodavatel_text: string | null
          sposob_uhrady: string | null
          kategoria: string | null
          predkontacia: string | null
          clenenie_dph: string | null
          odpocet: boolean | null
          poznamka: string | null
          created_by: string | null
          created_at: string
          updated_at: string
          pouzivatel_id: string | null
          predmet_text: string | null
          druh: string | null
          typ_dokladu: string | null
          kv_clenenie: string | null
          bankovy_ucet: string | null
          smer: string | null
          oznacenie: string | null
          odosielatel_text: string | null
          krajina: string | null
          variabilny_symbol: string | null
          pokladna: string | null
          rozuctovanie: Json | null
          iban_protistrany: string | null
          bez_dokladu: boolean
        }
        Insert: {
          id?: string
          company_id: string
          nazov: string
          poradie?: number
          aktivne?: boolean
          dodavatel_ico?: string | null
          dodavatel_text?: string | null
          sposob_uhrady?: string | null
          kategoria?: string | null
          predkontacia?: string | null
          clenenie_dph?: string | null
          odpocet?: boolean | null
          poznamka?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          pouzivatel_id?: string | null
          predmet_text?: string | null
          druh?: string | null
          typ_dokladu?: string | null
          kv_clenenie?: string | null
          bankovy_ucet?: string | null
          smer?: string | null
          oznacenie?: string | null
          odosielatel_text?: string | null
          krajina?: string | null
          variabilny_symbol?: string | null
          pokladna?: string | null
          rozuctovanie?: Json | null
          iban_protistrany?: string | null
          bez_dokladu?: boolean
        }
        Update: {
          id?: string
          company_id?: string
          nazov?: string
          poradie?: number
          aktivne?: boolean
          dodavatel_ico?: string | null
          dodavatel_text?: string | null
          sposob_uhrady?: string | null
          kategoria?: string | null
          predkontacia?: string | null
          clenenie_dph?: string | null
          odpocet?: boolean | null
          poznamka?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          pouzivatel_id?: string | null
          predmet_text?: string | null
          druh?: string | null
          typ_dokladu?: string | null
          kv_clenenie?: string | null
          bankovy_ucet?: string | null
          smer?: string | null
          oznacenie?: string | null
          odosielatel_text?: string | null
          krajina?: string | null
          variabilny_symbol?: string | null
          pokladna?: string | null
          rozuctovanie?: Json | null
          iban_protistrany?: string | null
          bez_dokladu?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "pravidla_uctovania_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      schvalovacie_cesty: {
        Row: {
          id: string
          company_id: string
          nazov: string
          urovne: Json
          podmienky: Json
          predvolena: boolean
          poradie: number
          created_at: string
        }
        Insert: {
          id?: string
          company_id: string
          nazov: string
          urovne?: Json
          podmienky?: Json
          predvolena?: boolean
          poradie?: number
          created_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          nazov?: string
          urovne?: Json
          podmienky?: Json
          predvolena?: boolean
          poradie?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "schvalovacie_cesty_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      schvalovanie: {
        Row: {
          id: string
          company_id: string
          agenda: string
          doklad_id: string
          cesta_id: string | null
          urovne: Json
          schvalena_uroven: number
          stav: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          company_id: string
          agenda: string
          doklad_id: string
          cesta_id?: string | null
          urovne?: Json
          schvalena_uroven?: number
          stav?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          agenda?: string
          doklad_id?: string
          cesta_id?: string | null
          urovne?: Json
          schvalena_uroven?: number
          stav?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "schvalovanie_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schvalovanie_cesta_id_fkey"
            columns: ["cesta_id"]
            isOneToOne: false
            referencedRelation: "schvalovacie_cesty"
            referencedColumns: ["id"]
          }
        ]
      }
      schvalovanie_historia: {
        Row: {
          id: string
          schvalovanie_id: string
          company_id: string
          user_id: string | null
          akcia: string
          uroven: number | null
          poznamka: string | null
          created_at: string
        }
        Insert: {
          id?: string
          schvalovanie_id: string
          company_id: string
          user_id?: string | null
          akcia: string
          uroven?: number | null
          poznamka?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          schvalovanie_id?: string
          company_id?: string
          user_id?: string | null
          akcia?: string
          uroven?: number | null
          poznamka?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "schvalovanie_historia_schvalovanie_id_fkey"
            columns: ["schvalovanie_id"]
            isOneToOne: false
            referencedRelation: "schvalovanie"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schvalovanie_historia_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      shoptet_napojenia: {
        Row: {
          company_id: string
          token_sifrovany: string
          eshop_nazov: string | null
          eshop_url: string | null
          posledny_import_at: string | null
          posledna_chyba: string | null
          updated_by: string | null
          updated_at: string
          auto_import: boolean
          auto_stavy: number[]
          auto_od: string | null
          stavy: Json | null
        }
        Insert: {
          company_id: string
          token_sifrovany: string
          eshop_nazov?: string | null
          eshop_url?: string | null
          posledny_import_at?: string | null
          posledna_chyba?: string | null
          updated_by?: string | null
          updated_at?: string
          auto_import?: boolean
          auto_stavy?: number[]
          auto_od?: string | null
          stavy?: Json | null
        }
        Update: {
          company_id?: string
          token_sifrovany?: string
          eshop_nazov?: string | null
          eshop_url?: string | null
          posledny_import_at?: string | null
          posledna_chyba?: string | null
          updated_by?: string | null
          updated_at?: string
          auto_import?: boolean
          auto_stavy?: number[]
          auto_od?: string | null
          stavy?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "shoptet_napojenia_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      vyuctovania_vydavkov: {
        Row: {
          id: string
          company_id: string
          nazov: string
          typ: string
          zamestnanec_id: string | null
          zamestnanec_meno: string | null
          obdobie_od: string | null
          obdobie_do: string | null
          zaloha: number
          mena: string
          predkontacia: string | null
          clenenie_dph: string | null
          datum_uctovania: string | null
          poznamka: string | null
          stav: string
          vyplatene_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
          kv_clenenie: string | null
        }
        Insert: {
          id?: string
          company_id: string
          nazov: string
          typ: string
          zamestnanec_id?: string | null
          zamestnanec_meno?: string | null
          obdobie_od?: string | null
          obdobie_do?: string | null
          zaloha?: number
          mena?: string
          predkontacia?: string | null
          clenenie_dph?: string | null
          datum_uctovania?: string | null
          poznamka?: string | null
          stav?: string
          vyplatene_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          kv_clenenie?: string | null
        }
        Update: {
          id?: string
          company_id?: string
          nazov?: string
          typ?: string
          zamestnanec_id?: string | null
          zamestnanec_meno?: string | null
          obdobie_od?: string | null
          obdobie_do?: string | null
          zaloha?: number
          mena?: string
          predkontacia?: string | null
          clenenie_dph?: string | null
          datum_uctovania?: string | null
          poznamka?: string | null
          stav?: string
          vyplatene_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          kv_clenenie?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vyuctovania_vydavkov_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      zasielkovna_napojenia: {
        Row: {
          company_id: string
          heslo_sifrovane: string
          api_kluc: string
          odosielatel: string | null
          posledna_chyba: string | null
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          company_id: string
          heslo_sifrovane: string
          api_kluc: string
          odosielatel?: string | null
          posledna_chyba?: string | null
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          heslo_sifrovane?: string
          api_kluc?: string
          odosielatel?: string | null
          posledna_chyba?: string | null
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "zasielkovna_napojenia_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }

      colne_kody: {
        Row: {
          kod: string
          rok: number
          kapitola: string
          popis_sk: string
          popis_cs: string | null
          popis_en: string | null
          popis_de: string | null
          popis_hu: string | null
          hladaj: string
        }
        Insert: {
          kod: string
          rok?: number
          kapitola: string
          popis_sk: string
          popis_cs?: string | null
          popis_en?: string | null
          popis_de?: string | null
          popis_hu?: string | null
          hladaj: string
        }
        Update: {
          kod?: string
          rok?: number
          kapitola?: string
          popis_sk?: string
          popis_cs?: string | null
          popis_en?: string | null
          popis_de?: string | null
          popis_hu?: string | null
          hladaj?: string
        }
        Relationships: []
      }
      kurzy_cnb: {
        Row: {
          den: string
          mena: string
          kurz: number
        }
        Insert: {
          den: string
          mena: string
          kurz: number
        }
        Update: {
          den?: string
          mena?: string
          kurz?: number
        }
        Relationships: []
      }
      vehicle_documents: {
        Row: {
          id: string
          company_id: string
          vehicle_id: string
          druh: string
          nazov: string
          file_path: string
          file_mime: string | null
          file_size: number | null
          platne_do: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          company_id: string
          vehicle_id: string
          druh?: string
          nazov: string
          file_path: string
          file_mime?: string | null
          file_size?: number | null
          platne_do?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          vehicle_id?: string
          druh?: string
          nazov?: string
          file_path?: string
          file_mime?: string | null
          file_size?: number | null
          platne_do?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_documents_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          }
        ]
      }
      vehicle_reminder_log: {
        Row: {
          id: string
          company_id: string
          vehicle_id: string
          kind: string
          due_date: string
          sent_at: string
        }
        Insert: {
          id?: string
          company_id: string
          vehicle_id: string
          kind: string
          due_date: string
          sent_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          vehicle_id?: string
          kind?: string
          due_date?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_reminder_log_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_reminder_log_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          }
        ]
      }
      webhook_outbox: {
        Row: {
          id: number
          company_id: string
          event: string
          entity_id: string
          created_at: string
          processed_at: string | null
          attempts: number
          error: string | null
        }
        Insert: {
          id: number
          company_id: string
          event: string
          entity_id: string
          created_at?: string
          processed_at?: string | null
          attempts?: number
          error?: string | null
        }
        Update: {
          id?: number
          company_id?: string
          event?: string
          entity_id?: string
          created_at?: string
          processed_at?: string | null
          attempts?: number
          error?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "webhook_outbox_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }

      oauth_clients: {
        Row: {
          client_id: string
          client_name: string | null
          redirect_uris: string[]
          created_at: string
        }
        Insert: {
          client_id: string
          client_name?: string | null
          redirect_uris: string[]
          created_at?: string
        }
        Update: {
          client_id?: string
          client_name?: string | null
          redirect_uris?: string[]
          created_at?: string
        }
        Relationships: []
      }
      oauth_codes: {
        Row: {
          code_hash: string
          client_id: string
          company_id: string
          user_id: string
          redirect_uri: string
          code_challenge: string
          scope: string | null
          expires_at: string
          used_at: string | null
          created_at: string
        }
        Insert: {
          code_hash: string
          client_id: string
          company_id: string
          user_id: string
          redirect_uri: string
          code_challenge: string
          scope?: string | null
          expires_at: string
          used_at?: string | null
          created_at?: string
        }
        Update: {
          code_hash?: string
          client_id?: string
          company_id?: string
          user_id?: string
          redirect_uri?: string
          code_challenge?: string
          scope?: string | null
          expires_at?: string
          used_at?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "oauth_codes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "oauth_clients"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "oauth_codes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      oauth_refresh_tokens: {
        Row: {
          token_hash: string
          client_id: string
          company_id: string
          user_id: string
          api_key_id: string | null
          scope: string | null
          expires_at: string
          revoked_at: string | null
          created_at: string
        }
        Insert: {
          token_hash: string
          client_id: string
          company_id: string
          user_id: string
          api_key_id?: string | null
          scope?: string | null
          expires_at: string
          revoked_at?: string | null
          created_at?: string
        }
        Update: {
          token_hash?: string
          client_id?: string
          company_id?: string
          user_id?: string
          api_key_id?: string | null
          scope?: string | null
          expires_at?: string
          revoked_at?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "oauth_refresh_tokens_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "oauth_clients"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "oauth_refresh_tokens_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oauth_refresh_tokens_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          }
        ]
      }







      podpora_prilohy: {
        Row: {
          id: string
          poziadavka_id: string
          sprava_id: string | null
          path: string
          name: string
          mime: string
          size: number
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          poziadavka_id: string
          sprava_id?: string | null
          path: string
          name: string
          mime: string
          size: number
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          poziadavka_id?: string
          sprava_id?: string | null
          path?: string
          name?: string
          mime?: string
          size?: number
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "podpora_prilohy_poziadavka_id_fkey"
            columns: ["poziadavka_id"]
            isOneToOne: false
            referencedRelation: "podpora_poziadavky"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podpora_prilohy_sprava_id_fkey"
            columns: ["sprava_id"]
            isOneToOne: false
            referencedRelation: "podpora_spravy"
            referencedColumns: ["id"]
          }
        ]
      }
      podpora_auto_opravy: {
        Row: {
          id: string
          poziadavka_id: string
          stav: string
          vetva: string | null
          commit_sha: string | null
          zlucene_sha: string | null
          pricina: string | null
          zmena: string | null
          istota: string | null
          subory: string[]
          diff: string | null
          kontrola: string | null
          chyba: string | null
          pokyn: string | null
          pokus: number
          schvalil: string | null
          schvalene_at: string | null
          zaciatok_at: string | null
          koniec_at: string | null
          created_at: string
          updated_at: string
          odpoved_zhrnutie: string | null
          odpoved_text: string | null
          odpoved_auto: boolean
          nasadena_at: string | null
          odpoved_odoslana_at: string | null
          odpoved_chyba: string | null
        }
        Insert: {
          id?: string
          poziadavka_id: string
          stav?: string
          vetva?: string | null
          commit_sha?: string | null
          zlucene_sha?: string | null
          pricina?: string | null
          zmena?: string | null
          istota?: string | null
          subory?: string[]
          diff?: string | null
          kontrola?: string | null
          chyba?: string | null
          pokyn?: string | null
          pokus?: number
          schvalil?: string | null
          schvalene_at?: string | null
          zaciatok_at?: string | null
          koniec_at?: string | null
          created_at?: string
          updated_at?: string
          odpoved_zhrnutie?: string | null
          odpoved_text?: string | null
          odpoved_auto?: boolean
          nasadena_at?: string | null
          odpoved_odoslana_at?: string | null
          odpoved_chyba?: string | null
        }
        Update: {
          id?: string
          poziadavka_id?: string
          stav?: string
          vetva?: string | null
          commit_sha?: string | null
          zlucene_sha?: string | null
          pricina?: string | null
          zmena?: string | null
          istota?: string | null
          subory?: string[]
          diff?: string | null
          kontrola?: string | null
          chyba?: string | null
          pokyn?: string | null
          pokus?: number
          schvalil?: string | null
          schvalene_at?: string | null
          zaciatok_at?: string | null
          koniec_at?: string | null
          created_at?: string
          updated_at?: string
          odpoved_zhrnutie?: string | null
          odpoved_text?: string | null
          odpoved_auto?: boolean
          nasadena_at?: string | null
          odpoved_odoslana_at?: string | null
          odpoved_chyba?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "podpora_auto_opravy_poziadavka_id_fkey"
            columns: ["poziadavka_id"]
            isOneToOne: false
            referencedRelation: "podpora_poziadavky"
            referencedColumns: ["id"]
          }
        ]
      }

      predlohy_uctovania: {
        Row: {
          id: string
          company_id: string
          nazov: string
          druh: string | null
          predkontacia: string | null
          clenenie_dph: string | null
          kv_clenenie: string | null
          pokladna: string | null
          rad: string | null
          poznamka: string | null
          poradie: number
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          company_id: string
          nazov: string
          druh?: string | null
          predkontacia?: string | null
          clenenie_dph?: string | null
          kv_clenenie?: string | null
          pokladna?: string | null
          rad?: string | null
          poznamka?: string | null
          poradie?: number
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          nazov?: string
          druh?: string | null
          predkontacia?: string | null
          clenenie_dph?: string | null
          kv_clenenie?: string | null
          pokladna?: string | null
          rad?: string | null
          poznamka?: string | null
          poradie?: number
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "predlohy_uctovania_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }

      preddefinovane_poznamky: {
        Row: {
          id: string
          company_id: string
          nazov: string
          text: string
          agendy: string[]
          poradie: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          company_id: string
          nazov?: string
          text: string
          agendy?: string[]
          poradie?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          nazov?: string
          text?: string
          agendy?: string[]
          poradie?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "preddefinovane_poznamky_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      email_sablony: {
        Row: {
          id: string
          company_id: string
          nazov: string
          typ_dokladu: string
          jazyk: string
          predmet: string
          text: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          company_id: string
          nazov: string
          typ_dokladu?: string
          jazyk?: string
          predmet: string
          text: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          nazov?: string
          typ_dokladu?: string
          jazyk?: string
          predmet?: string
          text?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_sablony_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      stavy_dokladov: {
        Row: {
          id: string
          company_id: string
          nazov: string
          farba: string
          poradie: number
          aktivne: boolean
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          company_id: string
          nazov: string
          farba?: string
          poradie?: number
          aktivne?: boolean
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          nazov?: string
          farba?: string
          poradie?: number
          aktivne?: boolean
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stavy_dokladov_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      stitky_firmy: {
        Row: {
          id: string
          company_id: string
          nazov: string
          farba: string
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          company_id: string
          nazov: string
          farba?: string
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          nazov?: string
          farba?: string
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stitky_firmy_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      zalohy_firmy: {
        Row: {
          id: string
          company_id: string
          created_by: string | null
          stav: string
          cesta: string | null
          velkost: number | null
          pocty: Json
          chyba: string | null
          created_at: string
          finished_at: string | null
        }
        Insert: {
          id?: string
          company_id: string
          created_by?: string | null
          stav?: string
          cesta?: string | null
          velkost?: number | null
          pocty?: Json
          chyba?: string | null
          created_at?: string
          finished_at?: string | null
        }
        Update: {
          id?: string
          company_id?: string
          created_by?: string | null
          stav?: string
          cesta?: string | null
          velkost?: number | null
          pocty?: Json
          chyba?: string | null
          created_at?: string
          finished_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "zalohy_firmy_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }

      parovanie_zariadenia: {
        Row: {
          id: string
          user_id: string
          token_hash: string
          expires_at: string
          pouzite_at: string | null
          created_at: string
          ip: string | null
          zariadenie: string | null
        }
        Insert: {
          id?: string
          user_id: string
          token_hash: string
          expires_at: string
          pouzite_at?: string | null
          created_at?: string
          ip?: string | null
          zariadenie?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          token_hash?: string
          expires_at?: string
          pouzite_at?: string | null
          created_at?: string
          ip?: string | null
          zariadenie?: string | null
        }
        Relationships: []
      }
      podpora_pristupy: {
        Row: {
          id: string
          company_id: string
          rozsah: string
          platne_do: string
          stav: string
          dovod: string | null
          udelil: string | null
          created_at: string
          ukoncil: string | null
          ukoncene_at: string | null
        }
        Insert: {
          id?: string
          company_id: string
          rozsah: string
          platne_do: string
          stav?: string
          dovod?: string | null
          udelil?: string | null
          created_at?: string
          ukoncil?: string | null
          ukoncene_at?: string | null
        }
        Update: {
          id?: string
          company_id?: string
          rozsah?: string
          platne_do?: string
          stav?: string
          dovod?: string | null
          udelil?: string | null
          created_at?: string
          ukoncil?: string | null
          ukoncene_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "podpora_pristupy_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      purchase_invoice_payments: {
        Row: {
          id: string
          company_id: string
          purchase_invoice_id: string
          amount: number
          currency: string
          paid_at: string
          method: string | null
          zdroj: string
          bank_transaction_id: string | null
          note: string | null
          created_by: string | null
          created_at: string
          external_id: string | null
        }
        Insert: {
          id?: string
          company_id: string
          purchase_invoice_id: string
          amount: number
          currency?: string
          paid_at?: string
          method?: string | null
          zdroj?: string
          bank_transaction_id?: string | null
          note?: string | null
          created_by?: string | null
          created_at?: string
          external_id?: string | null
        }
        Update: {
          id?: string
          company_id?: string
          purchase_invoice_id?: string
          amount?: number
          currency?: string
          paid_at?: string
          method?: string | null
          zdroj?: string
          bank_transaction_id?: string | null
          note?: string | null
          created_by?: string | null
          created_at?: string
          external_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_invoice_payments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_invoice_payments_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_invoice_payments_bank_transaction_id_fkey"
            columns: ["bank_transaction_id"]
            isOneToOne: false
            referencedRelation: "bank_transactions"
            referencedColumns: ["id"]
          }
        ]
      }


      telegram_admin_chaty: {
        Row: {
          chat_id: number
          user_id: string
          meno: string | null
          username: string | null
          created_at: string
        }
        Insert: {
          chat_id: number
          user_id: string
          meno?: string | null
          username?: string | null
          created_at?: string
        }
        Update: {
          chat_id?: number
          user_id?: string
          meno?: string | null
          username?: string | null
          created_at?: string
        }
        Relationships: []
      }
      telegram_chaty: {
        Row: {
          chat_id: number
          user_id: string | null
          meno: string | null
          username: string | null
          poziadavka_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          chat_id: number
          user_id?: string | null
          meno?: string | null
          username?: string | null
          poziadavka_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          chat_id?: number
          user_id?: string | null
          meno?: string | null
          username?: string | null
          poziadavka_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "telegram_chaty_poziadavka_id_fkey"
            columns: ["poziadavka_id"]
            isOneToOne: false
            referencedRelation: "podpora_poziadavky"
            referencedColumns: ["id"]
          }
        ]
      }
      telegram_kody: {
        Row: {
          kod_hash: string
          ucel: string
          user_id: string
          plati_do: string
          created_at: string
        }
        Insert: {
          kod_hash: string
          ucel: string
          user_id: string
          plati_do: string
          created_at?: string
        }
        Update: {
          kod_hash?: string
          ucel?: string
          user_id?: string
          plati_do?: string
          created_at?: string
        }
        Relationships: []
      }
      telegram_skupiny: {
        Row: {
          chat_id: number
          nazov: string | null
          aktivna: boolean
          sparoval: string | null
          created_at: string
        }
        Insert: {
          chat_id: number
          nazov?: string | null
          aktivna?: boolean
          sparoval?: string | null
          created_at?: string
        }
        Update: {
          chat_id?: number
          nazov?: string | null
          aktivna?: boolean
          sparoval?: string | null
          created_at?: string
        }
        Relationships: []
      }
      telegram_skupiny_spravy: {
        Row: {
          id: string
          chat_id: number
          message_id: number
          od_id: number | null
          od_meno: string | null
          od_username: string | null
          text: string | null
          prilohy: Json
          odpoved_na: number | null
          vybavene: boolean
          poznamka: string | null
          vybavene_at: string | null
          vybavil: string | null
          created_at: string
          upravene_at: string | null
        }
        Insert: {
          id?: string
          chat_id: number
          message_id: number
          od_id?: number | null
          od_meno?: string | null
          od_username?: string | null
          text?: string | null
          prilohy?: Json
          odpoved_na?: number | null
          vybavene?: boolean
          poznamka?: string | null
          vybavene_at?: string | null
          vybavil?: string | null
          created_at?: string
          upravene_at?: string | null
        }
        Update: {
          id?: string
          chat_id?: number
          message_id?: number
          od_id?: number | null
          od_meno?: string | null
          od_username?: string | null
          text?: string | null
          prilohy?: Json
          odpoved_na?: number | null
          vybavene?: boolean
          poznamka?: string | null
          vybavene_at?: string | null
          vybavil?: string | null
          created_at?: string
          upravene_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "telegram_skupiny_spravy_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "telegram_skupiny"
            referencedColumns: ["chat_id"]
          }
        ]
      }
      telegram_spravy_bota: {
        Row: {
          chat_id: number
          message_id: number
          poziadavka_id: string | null
          auto_oprava_id: string | null
          created_at: string
        }
        Insert: {
          chat_id: number
          message_id: number
          poziadavka_id?: string | null
          auto_oprava_id?: string | null
          created_at?: string
        }
        Update: {
          chat_id?: number
          message_id?: number
          poziadavka_id?: string | null
          auto_oprava_id?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "telegram_spravy_bota_poziadavka_id_fkey"
            columns: ["poziadavka_id"]
            isOneToOne: false
            referencedRelation: "podpora_poziadavky"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "telegram_spravy_bota_auto_oprava_id_fkey"
            columns: ["auto_oprava_id"]
            isOneToOne: false
            referencedRelation: "podpora_auto_opravy"
            referencedColumns: ["id"]
          }
        ]
      }
      telegram_updaty: {
        Row: {
          update_id: number
          created_at: string
        }
        Insert: {
          update_id: number
          created_at?: string
        }
        Update: {
          update_id?: number
          created_at?: string
        }
        Relationships: []
      }
      whatsapp_chaty: {
        Row: {
          id: string
          wa_id: string
          cislo_maska: string
          meno: string | null
          user_id: string | null
          poziadavka_id: string | null
          posledna_od_zakaznika_at: string | null
          nedorucene_od: string | null
          posledna_chyba: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          wa_id: string
          cislo_maska: string
          meno?: string | null
          user_id?: string | null
          poziadavka_id?: string | null
          posledna_od_zakaznika_at?: string | null
          nedorucene_od?: string | null
          posledna_chyba?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          wa_id?: string
          cislo_maska?: string
          meno?: string | null
          user_id?: string | null
          poziadavka_id?: string | null
          posledna_od_zakaznika_at?: string | null
          nedorucene_od?: string | null
          posledna_chyba?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_kody: {
        Row: {
          kod_hash: string
          user_id: string
          plati_do: string
          created_at: string
        }
        Insert: {
          kod_hash: string
          user_id: string
          plati_do: string
          created_at?: string
        }
        Update: {
          kod_hash?: string
          user_id?: string
          plati_do?: string
          created_at?: string
        }
        Relationships: []
      }
      whatsapp_prijate: {
        Row: {
          message_id: string
          created_at: string
        }
        Insert: {
          message_id: string
          created_at?: string
        }
        Update: {
          message_id?: string
          created_at?: string
        }
        Relationships: []
      }
      whatsapp_odoslane: {
        Row: {
          wamid: string
          chat_id: string
          poziadavka_id: string | null
          druh: string
          created_at: string
        }
        Insert: {
          wamid: string
          chat_id: string
          poziadavka_id?: string | null
          druh?: string
          created_at?: string
        }
        Update: {
          wamid?: string
          chat_id?: string
          poziadavka_id?: string | null
          druh?: string
          created_at?: string
        }
        Relationships: []
      }
      whatsapp_stav: {
        Row: {
          id: number
          webhook_overeny_at: string | null
          posledna_udalost_at: string | null
          posledna_sprava_at: string | null
          posledna_chyba: string | null
          posledna_chyba_at: string | null
        }
        Insert: {
          id?: number
          webhook_overeny_at?: string | null
          posledna_udalost_at?: string | null
          posledna_sprava_at?: string | null
          posledna_chyba?: string | null
          posledna_chyba_at?: string | null
        }
        Update: {
          id?: number
          webhook_overeny_at?: string | null
          posledna_udalost_at?: string | null
          posledna_sprava_at?: string | null
          posledna_chyba?: string | null
          posledna_chyba_at?: string | null
        }
        Relationships: []
      }
      whatsapp_strop: {
        Row: {
          id: number
          kluc: string
          druh: string
          created_at: string
        }
        Insert: {
          id?: number
          kluc: string
          druh: string
          created_at?: string
        }
        Update: {
          id?: number
          kluc?: string
          druh?: string
          created_at?: string
        }
        Relationships: []
      }





      admin_plan_limits: {
        Row: {
          kluc: string
          plan: string
          nazov: string
          jednotka: string
          zahrnute: number
          cena_usd: number | null
          za_mnozstvo: number
          poradie: number
          poznamka: string | null
          zdroj: string
          overene: string
          updated_at: string
        }
        Insert: {
          kluc: string
          plan?: string
          nazov: string
          jednotka: string
          zahrnute: number
          cena_usd?: number | null
          za_mnozstvo?: number
          poradie?: number
          poznamka?: string | null
          zdroj?: string
          overene: string
          updated_at?: string
        }
        Update: {
          kluc?: string
          plan?: string
          nazov?: string
          jednotka?: string
          zahrnute?: number
          cena_usd?: number | null
          za_mnozstvo?: number
          poradie?: number
          poznamka?: string | null
          zdroj?: string
          overene?: string
          updated_at?: string
        }
        Relationships: []
      }
      telegram_strop: {
        Row: {
          id: number
          chat_id: number
          druh: string
          created_at: string
        }
        Insert: {
          id: number
          chat_id: number
          druh: string
          created_at?: string
        }
        Update: {
          id?: number
          chat_id?: number
          druh?: string
          created_at?: string
        }
        Relationships: []
      }


      dph_overenia: {
        Row: {
          id: string
          company_id: string
          overene_at: string
          naposledy_at: string
          zdroj: string
          stav: string
          schema: string | null
          ic_dph: string | null
          platne_od: string | null
          zrusene_od: string | null
          zoznam_k: string | null
          zmena: string | null
          predosla_schema: string | null
          doplnene: Json | null
          nesulad: Json | null
          odpoved: Json | null
          sposob: string
          created_by: string | null
        }
        Insert: {
          id?: string
          company_id: string
          overene_at?: string
          naposledy_at?: string
          zdroj: string
          stav: string
          schema?: string | null
          ic_dph?: string | null
          platne_od?: string | null
          zrusene_od?: string | null
          zoznam_k?: string | null
          zmena?: string | null
          predosla_schema?: string | null
          doplnene?: Json | null
          nesulad?: Json | null
          odpoved?: Json | null
          sposob?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          company_id?: string
          overene_at?: string
          naposledy_at?: string
          zdroj?: string
          stav?: string
          schema?: string | null
          ic_dph?: string | null
          platne_od?: string | null
          zrusene_od?: string | null
          zoznam_k?: string | null
          zmena?: string | null
          predosla_schema?: string | null
          doplnene?: Json | null
          nesulad?: Json | null
          odpoved?: Json | null
          sposob?: string
          created_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dph_overenia_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      admin_usage_daily: {
        Row: {
          date: string
          egress_bytes: number
          realtime_messages: number
          edge_invocations: number
          egress_measured_bytes: number
          responses_total: number
          responses_without_length: number
          detail: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          date: string
          egress_bytes?: number
          realtime_messages?: number
          edge_invocations?: number
          egress_measured_bytes?: number
          responses_total?: number
          responses_without_length?: number
          detail: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          date?: string
          egress_bytes?: number
          realtime_messages?: number
          edge_invocations?: number
          egress_measured_bytes?: number
          responses_total?: number
          responses_without_length?: number
          detail?: Json
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }



      gps_pripojenia: {
        Row: {
          id: string
          company_id: string
          poskytovatel: string
          nazov: string
          prihlasenie_sifrovane: string
          prihlasenie_verejne: Json
          aktivne: boolean
          auto_sync: boolean
          stav: string
          neuplne: boolean
          posledna_sync_at: string | null
          posledna_chyba: string | null
          tankovania_do: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          company_id: string
          poskytovatel: string
          nazov?: string
          prihlasenie_sifrovane: string
          prihlasenie_verejne: Json
          aktivne?: boolean
          auto_sync?: boolean
          stav?: string
          neuplne?: boolean
          posledna_sync_at?: string | null
          posledna_chyba?: string | null
          tankovania_do?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          poskytovatel?: string
          nazov?: string
          prihlasenie_sifrovane?: string
          prihlasenie_verejne?: Json
          aktivne?: boolean
          auto_sync?: boolean
          stav?: string
          neuplne?: boolean
          posledna_sync_at?: string | null
          posledna_chyba?: string | null
          tankovania_do?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gps_pripojenia_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      gps_sync_logy: {
        Row: {
          id: string
          company_id: string
          pripojenie_id: string
          druh: string
          stav: string
          sprava: string | null
          detail: Json | null
          created_at: string
        }
        Insert: {
          id?: string
          company_id: string
          pripojenie_id: string
          druh: string
          stav: string
          sprava?: string | null
          detail?: Json | null
          created_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          pripojenie_id?: string
          druh?: string
          stav?: string
          sprava?: string | null
          detail?: Json | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gps_sync_logy_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gps_sync_logy_pripojenie_id_fkey"
            columns: ["pripojenie_id"]
            isOneToOne: false
            referencedRelation: "gps_pripojenia"
            referencedColumns: ["id"]
          }
        ]
      }
      gps_vozidla_vazby: {
        Row: {
          id: string
          company_id: string
          pripojenie_id: string
          externe_id: string
          nazov: string | null
          spz: string | null
          vin: string | null
          vehicle_id: string | null
          jazdy_do: string | null
          posledna_sync_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          company_id: string
          pripojenie_id: string
          externe_id: string
          nazov?: string | null
          spz?: string | null
          vin?: string | null
          vehicle_id?: string | null
          jazdy_do?: string | null
          posledna_sync_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          pripojenie_id?: string
          externe_id?: string
          nazov?: string | null
          spz?: string | null
          vin?: string | null
          vehicle_id?: string | null
          jazdy_do?: string | null
          posledna_sync_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gps_vozidla_vazby_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gps_vozidla_vazby_pripojenie_id_fkey"
            columns: ["pripojenie_id"]
            isOneToOne: false
            referencedRelation: "gps_pripojenia"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gps_vozidla_vazby_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          }
        ]
      }
      transeu_napojenia: {
        Row: {
          company_id: string
          client_id: string | null
          client_secret_sifrovany: string | null
          api_kluc_sifrovany: string | null
          access_token_sifrovany: string | null
          refresh_token_sifrovany: string | null
          token_plati_do: string | null
          stav: string
          firma_nazov: string | null
          firma_vat_id: string | null
          auto_sync: boolean
          auto_od: string | null
          posledna_sync_at: string | null
          posledna_chyba: string | null
          updated_by: string | null
          created_at: string
          updated_at: string
          obnova_zamok_do: string | null
        }
        Insert: {
          company_id: string
          client_id?: string | null
          client_secret_sifrovany?: string | null
          api_kluc_sifrovany?: string | null
          access_token_sifrovany?: string | null
          refresh_token_sifrovany?: string | null
          token_plati_do?: string | null
          stav?: string
          firma_nazov?: string | null
          firma_vat_id?: string | null
          auto_sync?: boolean
          auto_od?: string | null
          posledna_sync_at?: string | null
          posledna_chyba?: string | null
          updated_by?: string | null
          created_at?: string
          updated_at?: string
          obnova_zamok_do?: string | null
        }
        Update: {
          company_id?: string
          client_id?: string | null
          client_secret_sifrovany?: string | null
          api_kluc_sifrovany?: string | null
          access_token_sifrovany?: string | null
          refresh_token_sifrovany?: string | null
          token_plati_do?: string | null
          stav?: string
          firma_nazov?: string | null
          firma_vat_id?: string | null
          auto_sync?: boolean
          auto_od?: string | null
          posledna_sync_at?: string | null
          posledna_chyba?: string | null
          updated_by?: string | null
          created_at?: string
          updated_at?: string
          obnova_zamok_do?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transeu_napojenia_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      transeu_objednavky: {
        Row: {
          id: string
          company_id: string
          transeu_id: string
          cislo: string | null
          referencia: string | null
          stav: string | null
          zakaznik_nazov: string | null
          zakaznik_vat_id: string | null
          nakladka: string | null
          nakladka_krajina: string | null
          nakladka_od: string | null
          vykladka: string | null
          vykladka_krajina: string | null
          vykladka_do: string | null
          vzdialenost_km: number | null
          cena: number | null
          mena: string | null
          typ_ceny: string | null
          splatnost_dni: number | null
          ma_fakturu_v_transeu: boolean
          data: Json | null
          sales_order_id: string | null
          invoice_id: string | null
          faktura_odoslana_at: string | null
          faktura_media_id: string | null
          chyba: string | null
          stiahnuta_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          company_id: string
          transeu_id: string
          cislo?: string | null
          referencia?: string | null
          stav?: string | null
          zakaznik_nazov?: string | null
          zakaznik_vat_id?: string | null
          nakladka?: string | null
          nakladka_krajina?: string | null
          nakladka_od?: string | null
          vykladka?: string | null
          vykladka_krajina?: string | null
          vykladka_do?: string | null
          vzdialenost_km?: number | null
          cena?: number | null
          mena?: string | null
          typ_ceny?: string | null
          splatnost_dni?: number | null
          ma_fakturu_v_transeu?: boolean
          data?: Json | null
          sales_order_id?: string | null
          invoice_id?: string | null
          faktura_odoslana_at?: string | null
          faktura_media_id?: string | null
          chyba?: string | null
          stiahnuta_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          transeu_id?: string
          cislo?: string | null
          referencia?: string | null
          stav?: string | null
          zakaznik_nazov?: string | null
          zakaznik_vat_id?: string | null
          nakladka?: string | null
          nakladka_krajina?: string | null
          nakladka_od?: string | null
          vykladka?: string | null
          vykladka_krajina?: string | null
          vykladka_do?: string | null
          vzdialenost_km?: number | null
          cena?: number | null
          mena?: string | null
          typ_ceny?: string | null
          splatnost_dni?: number | null
          ma_fakturu_v_transeu?: boolean
          data?: Json | null
          sales_order_id?: string | null
          invoice_id?: string | null
          faktura_odoslana_at?: string | null
          faktura_media_id?: string | null
          chyba?: string | null
          stiahnuta_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transeu_objednavky_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transeu_objednavky_sales_order_id_fkey"
            columns: ["sales_order_id"]
            isOneToOne: false
            referencedRelation: "sales_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transeu_objednavky_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          }
        ]
      }


      palivove_karty_logy: {
        Row: {
          id: string
          company_id: string
          pripojenie_id: string
          druh: string
          stav: string
          sprava: string | null
          detail: Json | null
          created_at: string
        }
        Insert: {
          id?: string
          company_id: string
          pripojenie_id: string
          druh: string
          stav: string
          sprava?: string | null
          detail?: Json | null
          created_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          pripojenie_id?: string
          druh?: string
          stav?: string
          sprava?: string | null
          detail?: Json | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "palivove_karty_logy_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "palivove_karty_logy_pripojenie_id_fkey"
            columns: ["pripojenie_id"]
            isOneToOne: false
            referencedRelation: "palivove_karty_pripojenia"
            referencedColumns: ["id"]
          }
        ]
      }
      palivove_karty_pripojenia: {
        Row: {
          id: string
          company_id: string
          poskytovatel: string
          nazov: string
          prihlasenie_sifrovane: string
          prihlasenie_verejne: Json
          rezim: string
          aktivne: boolean
          auto_sync: boolean
          stav: string
          posledna_sync_at: string | null
          posledna_chyba: string | null
          transakcie_do: string | null
          faktury_do: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          company_id: string
          poskytovatel: string
          nazov?: string
          prihlasenie_sifrovane: string
          prihlasenie_verejne: Json
          rezim?: string
          aktivne?: boolean
          auto_sync?: boolean
          stav?: string
          posledna_sync_at?: string | null
          posledna_chyba?: string | null
          transakcie_do?: string | null
          faktury_do?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          poskytovatel?: string
          nazov?: string
          prihlasenie_sifrovane?: string
          prihlasenie_verejne?: Json
          rezim?: string
          aktivne?: boolean
          auto_sync?: boolean
          stav?: string
          posledna_sync_at?: string | null
          posledna_chyba?: string | null
          transakcie_do?: string | null
          faktury_do?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "palivove_karty_pripojenia_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }
      palivove_karty_transakcie: {
        Row: {
          id: string
          company_id: string
          pripojenie_id: string
          poskytovatel: string
          externe_id: string
          cas: string
          datum: string
          karta: string | null
          spz: string | null
          vodic: string | null
          vehicle_id: string | null
          produkt: string | null
          produkt_kod: string | null
          je_palivo: boolean
          mnozstvo: number | null
          jednotka: string | null
          zaklad: number
          dph: number
          sadzba_dph: number | null
          spolu: number
          mena: string
          krajina: string | null
          krajina_dph: string | null
          miesto: string | null
          tachometer_km: number | null
          faktura_cislo: string | null
          faktura_datum: string | null
          dobropis: boolean
          purchase_invoice_id: string | null
          fuel_record_id: string | null
          blocek_id: string | null
          surove: Json | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          company_id: string
          pripojenie_id: string
          poskytovatel: string
          externe_id: string
          cas: string
          datum: string
          karta?: string | null
          spz?: string | null
          vodic?: string | null
          vehicle_id?: string | null
          produkt?: string | null
          produkt_kod?: string | null
          je_palivo?: boolean
          mnozstvo?: number | null
          jednotka?: string | null
          zaklad?: number
          dph?: number
          sadzba_dph?: number | null
          spolu?: number
          mena?: string
          krajina?: string | null
          krajina_dph?: string | null
          miesto?: string | null
          tachometer_km?: number | null
          faktura_cislo?: string | null
          faktura_datum?: string | null
          dobropis?: boolean
          purchase_invoice_id?: string | null
          fuel_record_id?: string | null
          blocek_id?: string | null
          surove?: Json | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          pripojenie_id?: string
          poskytovatel?: string
          externe_id?: string
          cas?: string
          datum?: string
          karta?: string | null
          spz?: string | null
          vodic?: string | null
          vehicle_id?: string | null
          produkt?: string | null
          produkt_kod?: string | null
          je_palivo?: boolean
          mnozstvo?: number | null
          jednotka?: string | null
          zaklad?: number
          dph?: number
          sadzba_dph?: number | null
          spolu?: number
          mena?: string
          krajina?: string | null
          krajina_dph?: string | null
          miesto?: string | null
          tachometer_km?: number | null
          faktura_cislo?: string | null
          faktura_datum?: string | null
          dobropis?: boolean
          purchase_invoice_id?: string | null
          fuel_record_id?: string | null
          blocek_id?: string | null
          surove?: Json | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "palivove_karty_transakcie_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "palivove_karty_transakcie_pripojenie_id_fkey"
            columns: ["pripojenie_id"]
            isOneToOne: false
            referencedRelation: "palivove_karty_pripojenia"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "palivove_karty_transakcie_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "palivove_karty_transakcie_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "palivove_karty_transakcie_fuel_record_id_fkey"
            columns: ["fuel_record_id"]
            isOneToOne: false
            referencedRelation: "fuel_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "palivove_karty_transakcie_blocek_id_fkey"
            columns: ["blocek_id"]
            isOneToOne: false
            referencedRelation: "expense_documents"
            referencedColumns: ["id"]
          }
        ]
      }
      palivove_karty_vazby: {
        Row: {
          id: string
          company_id: string
          pripojenie_id: string
          karta: string
          spz: string | null
          vodic: string | null
          vehicle_id: string | null
          rucne: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          company_id: string
          pripojenie_id: string
          karta: string
          spz?: string | null
          vodic?: string | null
          vehicle_id?: string | null
          rucne?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          pripojenie_id?: string
          karta?: string
          spz?: string | null
          vodic?: string | null
          vehicle_id?: string | null
          rucne?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "palivove_karty_vazby_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "palivove_karty_vazby_pripojenie_id_fkey"
            columns: ["pripojenie_id"]
            isOneToOne: false
            referencedRelation: "palivove_karty_pripojenia"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "palivove_karty_vazby_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          }
        ]
      }

      systemove_chyby: {
        Row: {
          id: string
          odtlacok: string
          zdroj: string
          uroven: string
          sprava: string
          stack: string | null
          trasa: string | null
          metoda: string | null
          http_status: number | null
          company_id: string | null
          user_id: string | null
          user_agent: string | null
          vydanie: string | null
          pocet: number
          prvy_vyskyt: string
          posledny_vyskyt: string
          vyriesene_at: string | null
          vyriesil: string | null
          znovu_otvorene: number
          posledne_upozornenie_at: string | null
        }
        Insert: {
          id?: string
          odtlacok: string
          zdroj: string
          uroven?: string
          sprava: string
          stack?: string | null
          trasa?: string | null
          metoda?: string | null
          http_status?: number | null
          company_id?: string | null
          user_id?: string | null
          user_agent?: string | null
          vydanie?: string | null
          pocet?: number
          prvy_vyskyt?: string
          posledny_vyskyt?: string
          vyriesene_at?: string | null
          vyriesil?: string | null
          znovu_otvorene?: number
          posledne_upozornenie_at?: string | null
        }
        Update: {
          id?: string
          odtlacok?: string
          zdroj?: string
          uroven?: string
          sprava?: string
          stack?: string | null
          trasa?: string | null
          metoda?: string | null
          http_status?: number | null
          company_id?: string | null
          user_id?: string | null
          user_agent?: string | null
          vydanie?: string | null
          pocet?: number
          prvy_vyskyt?: string
          posledny_vyskyt?: string
          vyriesene_at?: string | null
          vyriesil?: string | null
          znovu_otvorene?: number
          posledne_upozornenie_at?: string | null
        }
        Relationships: []
      }

      bank_suhlas_upozornenia: {
        Row: {
          id: string
          company_id: string
          ref_id: string
          druh: string
          termin: string
          prijemca: string | null
          created_at: string
        }
        Insert: {
          id?: string
          company_id: string
          ref_id: string
          druh: string
          termin: string
          prijemca?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          company_id?: string
          ref_id?: string
          druh?: string
          termin?: string
          prijemca?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_suhlas_upozornenia_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          }
        ]
      }


      oprava_rozpisu_dph_audit: {
        Row: {
          id: number
          run_id: string
          tabulka: string
          document_id: string
          company_id: string | null
          akcia: string
          old_values: Json
          new_values: Json
          reason: string | null
          created_at: string
        }
        Insert: {
          id: number
          run_id: string
          tabulka: string
          document_id: string
          company_id?: string | null
          akcia: string
          old_values: Json
          new_values: Json
          reason?: string | null
          created_at?: string
        }
        Update: {
          id?: number
          run_id?: string
          tabulka?: string
          document_id?: string
          company_id?: string | null
          akcia?: string
          old_values?: Json
          new_values?: Json
          reason?: string | null
          created_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      stock_items_with_availability: {
        Row: {
          archived_at: string | null
          available_qty: number | null
          avg_purchase_price: number | null
          barcode: string | null
          category_id: string | null
          company_id: string | null
          created_at: string | null
          description: string | null
          id: string | null
          last_purchase_price: number | null
          location: string | null
          min_stock: number | null
          name_en: string | null
          on_hand_qty: number | null
          photo_url: string | null
          product_id: string | null
          purchase_price: number | null
          reserved_qty: number | null
          sale_price: number | null
          sku: string | null
          supplier_id: string | null
          track_stock: boolean | null
          unit: string | null
          updated_at: string | null
          vat_rate: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "stock_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_items_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      blocky_na_overenie_fs: {
        Args: { p_limit: number; p_ids?: string[] | null }
        Returns: { id: string; company_id: string; uid: string }[]
      }
      admin_db_usage_stats: { Args: never; Returns: Json }
      ai_pouzitie_suhrn: {
        Args: { _od: string }
        Returns: {
          den: string
          poskytovatel: string
          model: string
          ucel: string
          ok: boolean
          volani: number
          vstup: number
          vystup: number
          trvanie: number
        }[]
      }
      apply_stock_movement: {
        Args: {
          _company_id: string
          _delta: number
          _stock_item_id: string
          _warehouse_id: string
        }
        Returns: undefined
      }
      create_company_with_owner: {
        Args: {
          _city?: string
          _country?: string
          _default_currency?: string
          _dic?: string
          _email?: string
          _iban?: string
          _ic_dph?: string
          _ico?: string
          _name: string
          _phone?: string
          _street?: string
          _vat_payer?: boolean
          _vat_scheme?: string
          _zip?: string
        }
        Returns: string
      }
      default_warehouse_id: { Args: { _company_id: string }; Returns: string }
      employee_get_pii: {
        Args: { _employee_id: string }
        Returns: {
          op_cislo: string
          rodne_cislo: string
        }[]
      }
      employee_get_pii_service: {
        Args: { _employee_id: string; _user_id: string }
        Returns: {
          op_cislo: string
          rodne_cislo: string
        }[]
      }
      employee_log_access: {
        Args: { _action: string; _employee_id: string }
        Returns: undefined
      }
      employee_log_export: { Args: { _company_id: string }; Returns: undefined }
      employee_pii_key: { Args: never; Returns: string }
      employee_pii_present: {
        Args: { _employee_id: string }
        Returns: {
          ma_op: boolean
          ma_rodne_cislo: boolean
        }[]
      }
      employee_set_pii: {
        Args: { _employee_id: string; _op_cislo: string; _rodne_cislo: string }
        Returns: undefined
      }
      expire_stale_reservations: { Args: never; Returns: number }
      faktero_can_write: {
        Args: { _company_id: string; _kind: string }
        Returns: boolean
      }
      faktero_invoice_pdf_hash: {
        Args: { _invoice_id: string }
        Returns: string
      }
      faktero_next_invoice_number: {
        Args: {
          _company_id: string
          _issue_date?: string
          _type?: string
          _series_id?: string | null
        }
        Returns: Json
      }
      faktero_cisla_splatok: {
        Args: {
          _company_id: string
          _contract_id: string
          _installment_ids?: string[] | null
        }
        Returns: number
      }
      faktero_next_series_number: {
        Args: {
          _company_id: string
          _kind: string
          _series_id?: string | null
          _date?: string | null
        }
        Returns: Json
      }
      faktero_rad_pre_druh: {
        Args: { _company_id: string; _kind: string }
        Returns: string
      }
      faktero_process_trial_expiry: { Args: never; Returns: number }
      faktero_recurring_cron_status: { Args: never; Returns: Json }
      faktero_release_invoice_numbers: {
        Args: { _company_id: string; _numbers?: string[] }
        Returns: number
      }
      faktero_reserve_invoice_numbers: {
        Args: {
          _company_id: string
          _count?: number
          _days?: number
          _device?: string
        }
        Returns: Json
      }
      faktero_schema_ddl: { Args: never; Returns: string }
      faktero_stav_prihlaseni: {
        Args: { _ids: string[] }
        Returns: {
          banned_until: string
          email_confirmed_at: string
          id: string
          last_sign_in_at: string
        }[]
      }
      faktero_zmaz_firmu: { Args: { _company_id: string }; Returns: undefined }
      faktero_je_testovacia: { Args: { _company_id: string }; Returns: boolean }
      faktero_obnov_testovaciu_firmu: { Args: { _company_id: string }; Returns: string }
      get_company_role: {
        Args: { _company_id: string; _user_id: string }
        Returns: Database["public"]["Enums"]["company_role"]
      }
      importuj_cennik: {
        Args: { p_company_id: string; p_polozky: Json; p_nove_hladiny?: string[] }
        Returns: Json
      }
      is_company_admin: {
        Args: { _company_id: string; _user_id: string }
        Returns: boolean
      }
      is_company_member: {
        Args: { _company_id: string; _user_id: string }
        Returns: boolean
      }
      is_company_writer: {
        Args: { _company_id: string; _user_id: string }
        Returns: boolean
      }
      is_platform_admin: { Args: { _user_id: string }; Returns: boolean }
      next_platform_invoice_number: { Args: never; Returns: string }
      je_blokovana_domena: { Args: { p_email: string }; Returns: boolean }
      odosielanie_rezervuj: {
        Args: {
          p_adresati: string[]
          p_company: string
          p_doklad: string | null
          p_druh: string
          p_max_den: number
          p_max_doklad: number
          p_max_hodina: number
          p_predmet: string
          p_user: string | null
        }
        Returns: Json
      }
      odosielanie_zapis_blok: {
        Args: {
          p_company: string
          p_detail: string
          p_dovod: string
          p_druh: string
          p_len_vystraha: boolean
          p_pocet: number
          p_prah: number
          p_predmet: string
          p_ukazka: string
          p_user: string | null
        }
        Returns: Json
      }
      prune_operational_logs: {
        Args: never
        Returns: {
          rows_affected: number
          table_name: string
        }[]
      }
      recompute_stock_avg_cost: {
        Args: { _stock_item_id: string }
        Returns: Json
      }
      uloz_upravu_faktury: {
        Args: {
          p_hlavicka: Json
          p_id: string
          p_polozky: Json
          p_povodne_upravena?: string | null
        }
        Returns: string
      }
    }
    Enums: {
      accounting_system: "pohoda" | "omega" | "money" | "alfa_plus" | "other"
      api_key_mode: "test" | "live"
      cash_entry_type: "prijem" | "vydaj"
      company_role: "owner" | "admin" | "accountant" | "employee" | "custom"
      efaktura_channel: "peppol" | "digitalny_postar" | "email" | "manual"
      efaktura_delivery_status:
        | "pending"
        | "sent"
        | "accepted"
        | "delivered"
        | "failed"
        | "rejected"
      efaktura_doc_format: "ubl_2_1" | "peppol_bis_3" | "cii_d16b"
      efaktura_doc_status:
        | "draft"
        | "generated"
        | "validated"
        | "invalid"
        | "archived"
      efaktura_received_status:
        | "received"
        | "parsed"
        | "matched"
        | "accepted"
        | "rejected"
        | "archived"
      financing_kind: "leasing" | "uver" | "kontokorent"
      inventory_count_status: "open" | "completed" | "cancelled"
      invoice_status:
        | "draft"
        | "issued"
        | "sent"
        | "paid"
        | "overdue"
        | "cancelled"
      invoice_type: "regular" | "proforma" | "credit_note" | "debit_note" | "advance_payment"
      job_status: "active" | "closed" | "cancelled"
      purchase_order_status:
        | "draft"
        | "sent"
        | "partially_received"
        | "received"
        | "cancelled"
      quote_status:
        | "draft"
        | "sent"
        | "accepted"
        | "rejected"
        | "expired"
        | "converted"
      recurring_frequency: "weekly" | "monthly" | "quarterly" | "yearly"
      sales_order_status:
        | "draft"
        | "confirmed"
        | "partially_invoiced"
        | "completed"
        | "cancelled"
      stock_movement_type:
        | "prijem"
        | "vydaj"
        | "oprava"
        | "inventura"
        | "faktura"
        | "dobropis"
      stock_transfer_status: "draft" | "completed" | "cancelled"
      subscription_status:
        | "trialing"
        | "active"
        | "past_due"
        | "cancelled"
        | "expired"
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
      accounting_system: ["pohoda", "omega", "money", "alfa_plus", "other"],
      api_key_mode: ["test", "live"],
      cash_entry_type: ["prijem", "vydaj"],
      company_role: ["owner", "admin", "accountant", "employee", "custom"],
      efaktura_channel: ["peppol", "digitalny_postar", "email", "manual"],
      efaktura_delivery_status: [
        "pending",
        "sent",
        "accepted",
        "delivered",
        "failed",
        "rejected",
      ],
      efaktura_doc_format: ["ubl_2_1", "peppol_bis_3", "cii_d16b"],
      efaktura_doc_status: [
        "draft",
        "generated",
        "validated",
        "invalid",
        "archived",
      ],
      efaktura_received_status: [
        "received",
        "parsed",
        "matched",
        "accepted",
        "rejected",
        "archived",
      ],
      financing_kind: ["leasing", "uver", "kontokorent"],
      inventory_count_status: ["open", "completed", "cancelled"],
      invoice_status: [
        "draft",
        "issued",
        "sent",
        "paid",
        "overdue",
        "cancelled",
      ],
      invoice_type: ["regular", "proforma", "credit_note", "debit_note", "advance_payment"],
      job_status: ["active", "closed", "cancelled"],
      purchase_order_status: [
        "draft",
        "sent",
        "partially_received",
        "received",
        "cancelled",
      ],
      quote_status: [
        "draft",
        "sent",
        "accepted",
        "rejected",
        "expired",
        "converted",
      ],
      recurring_frequency: ["weekly", "monthly", "quarterly", "yearly"],
      sales_order_status: [
        "draft",
        "confirmed",
        "partially_invoiced",
        "completed",
        "cancelled",
      ],
      stock_movement_type: [
        "prijem",
        "vydaj",
        "oprava",
        "inventura",
        "faktura",
        "dobropis",
      ],
      stock_transfer_status: ["draft", "completed", "cancelled"],
      subscription_status: [
        "trialing",
        "active",
        "past_due",
        "cancelled",
        "expired",
      ],
    },
  },
} as const
