<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('game_sessions', function (Blueprint $table): void {
            $table->unsignedBigInteger('fast_money_team_id')->nullable()->after('round');
            $table->string('fast_money_player_one_name', 100)->nullable()->after('fast_money_team_id');
            $table->string('fast_money_player_two_name', 100)->nullable()->after('fast_money_player_one_name');
        });

        Schema::create('game_fast_money_answers', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('game_session_id')->constrained()->cascadeOnDelete();
            $table->foreignId('game_question_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('player_number');
            $table->string('text', 150);
            $table->unsignedBigInteger('matched_game_answer_id')->nullable();
            $table->timestamp('judged_at')->nullable();
            $table->timestamps();

            $table->unique(['game_question_id', 'player_number']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('game_fast_money_answers');

        Schema::table('game_sessions', function (Blueprint $table): void {
            $table->dropColumn([
                'fast_money_team_id',
                'fast_money_player_one_name',
                'fast_money_player_two_name',
            ]);
        });
    }
};
