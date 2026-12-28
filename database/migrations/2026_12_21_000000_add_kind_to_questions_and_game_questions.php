<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('questions', function (Blueprint $table): void {
            $table->string('kind', 20)->default('main')->after('text');
            $table->index(['survey_id', 'kind', 'position']);
        });

        Schema::table('game_questions', function (Blueprint $table): void {
            $table->string('kind', 20)->default('main')->after('text');
            $table->index(['game_session_id', 'kind', 'position']);
        });

        if (Schema::hasColumn('surveys', 'mode')) {
            $fastMoneySurveyIds = DB::table('surveys')
                ->where('mode', 'fast_money')
                ->pluck('id');

            if ($fastMoneySurveyIds->isNotEmpty()) {
                DB::table('questions')
                    ->whereIn('survey_id', $fastMoneySurveyIds)
                    ->update(['kind' => 'fast_money']);

                $gameIds = DB::table('game_sessions')
                    ->whereIn('survey_id', $fastMoneySurveyIds)
                    ->pluck('id');

                if ($gameIds->isNotEmpty()) {
                    DB::table('game_sessions')
                        ->whereIn('id', $gameIds)
                        ->update(['round' => 'fast_money']);

                    DB::table('game_questions')
                        ->whereIn('game_session_id', $gameIds)
                        ->update(['kind' => 'fast_money']);
                }
            }

            Schema::table('surveys', function (Blueprint $table): void {
                $table->dropColumn('mode');
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('game_questions', function (Blueprint $table): void {
            $table->dropIndex(['game_session_id', 'kind', 'position']);
            $table->dropColumn('kind');
        });

        Schema::table('questions', function (Blueprint $table): void {
            $table->dropIndex(['survey_id', 'kind', 'position']);
            $table->dropColumn('kind');
        });
    }
};
